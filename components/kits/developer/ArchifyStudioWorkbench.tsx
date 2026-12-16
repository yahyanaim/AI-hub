'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import {
  ARCHIFY_TEMPLATES,
  buildStandaloneArchifyHtml,
  compileArchifyDiagram,
  type ArchifyCanvasTheme,
  type ArchifyComponent,
  type ArchifyDiagramType,
  type ArchifyDocument,
  type ArchifyPreset,
} from '@/lib/kits/archify/engine'
import styles from './archify-studio.module.css'

const STORAGE_KEY = 'aihub-archify-studio-doc:v1'

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function ArchifyStudioWorkbench({
  toolbarTarget,
  onStatusChange,
}: {
  toolbarTarget?: HTMLElement | null
  onStatusChange?: (status: string) => void
}) {
  const [doc, setDoc] = useState<ArchifyDocument>(() => ARCHIFY_TEMPLATES.architecture.doc)
  const [jsonText, setJsonText] = useState(() => JSON.stringify(ARCHIFY_TEMPLATES.architecture.doc, null, 2))
  const [jsonError, setJsonError] = useState('')
  const [editorTab, setEditorTab] = useState<'visual' | 'json'>('visual')
  const [preset, setPreset] = useState<ArchifyPreset>('classic')
  const [canvasTheme, setCanvasTheme] = useState<ArchifyCanvasTheme>('light')
  const [zoom, setZoom] = useState(1)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [activeViewId, setActiveViewId] = useState<string | null>(null)

  // Quick add node inputs
  const [newLabel, setNewLabel] = useState('')
  const [newSublabel, setNewSublabel] = useState('')
  const [newType, setNewType] = useState<ArchifyComponent['type']>('backend')
  const [connectFrom, setConnectFrom] = useState('')
  const [connectTo, setConnectTo] = useState('')
  const [connectLabel, setConnectLabel] = useState('')

  const importRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as ArchifyDocument
        if (parsed && parsed.diagram_type && parsed.meta?.title) {
          setDoc(parsed)
          setJsonText(JSON.stringify(parsed, null, 2))
        }
      }
    } catch {}
  }, [])

  const applyDoc = useCallback((next: ArchifyDocument) => {
    setDoc(next)
    setJsonText(JSON.stringify(next, null, 2))
    setJsonError('')
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {}
  }, [])

  const switchTemplate = useCallback(
    (type: ArchifyDiagramType) => {
      const tpl = ARCHIFY_TEMPLATES[type]
      setSelectedNodeId(null)
      setActiveViewId(null)
      setSearchQuery('')
      applyDoc(structuredClone(tpl.doc))
      onStatusChange?.(`Loaded Archify ${tpl.label} template`)
    },
    [applyDoc, onStatusChange],
  )

  const handleJsonEdit = (raw: string) => {
    setJsonText(raw)
    try {
      const parsed = JSON.parse(raw) as ArchifyDocument
      if (!parsed || typeof parsed !== 'object' || !parsed.diagram_type || !parsed.meta?.title) {
        setJsonError('JSON must include "diagram_type" and "meta.title".')
        return
      }
      setDoc(parsed)
      setJsonError('')
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed))
      } catch {}
    } catch (err) {
      setJsonError((err as Error).message || 'Invalid JSON syntax')
    }
  }

  // Determine focused node IDs (search, guided view, or clicked node focus lens)
  const baseCompiled = useMemo(
    () => compileArchifyDiagram(doc, { preset, theme: canvasTheme }),
    [canvasTheme, doc, preset],
  )

  const focusedIds = useMemo(() => {
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase()
      const hits = baseCompiled.nodes
        .filter((n) => n.label.toLowerCase().includes(q) || n.id.toLowerCase().includes(q) || (n.sublabel?.toLowerCase().includes(q) ?? false))
        .map((n) => n.id)
      return hits.length ? hits : undefined
    }
    if (activeViewId && doc.meta.views) {
      const view = doc.meta.views.find((v) => v.id === activeViewId)
      if (view?.focus?.length) return view.focus
    }
    if (selectedNodeId) {
      const set = new Set<string>([selectedNodeId])
      for (const e of baseCompiled.edgeLinks) {
        if (e.from === selectedNodeId) set.add(e.to)
        if (e.to === selectedNodeId) set.add(e.from)
      }
      return Array.from(set)
    }
    return undefined
  }, [activeViewId, baseCompiled.edgeLinks, baseCompiled.nodes, doc.meta.views, searchQuery, selectedNodeId])

  const compiled = useMemo(
    () => compileArchifyDiagram(doc, { preset, theme: canvasTheme, focusedIds }),
    [canvasTheme, doc, focusedIds, preset],
  )

  useEffect(() => {
    onStatusChange?.(
      `Archify · ${doc.diagram_type.toUpperCase()} · ${compiled.nodes.length} nodes · ${compiled.edgeLinks.length} links · Local`,
    )
  }, [compiled.edgeLinks.length, compiled.nodes.length, doc.diagram_type, onStatusChange])

  const selectedNode = useMemo(
    () => compiled.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [compiled.nodes, selectedNodeId],
  )

  const handleAddElement = () => {
    const label = newLabel.trim()
    if (!label) return
    const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || `node_${Date.now().toString(36)}`
    const next = structuredClone(doc)

    if (next.diagram_type === 'architecture') {
      const list = next.components ?? []
      const col = list.length % 4
      const row = Math.floor(list.length / 4)
      list.push({
        id,
        type: newType,
        label,
        sublabel: newSublabel.trim() || undefined,
        pos: [60 + col * 210, 90 + row * 125],
        size: [140, 58],
      })
      next.components = list
    } else if (next.diagram_type === 'erd') {
      const list = next.entities ?? []
      list.push({
        id,
        label,
        tag: newSublabel.trim() || 'module',
        row: Math.floor(list.length / 3),
        col: list.length % 3,
        attributes: [
          { name: 'id', type: 'uuid', key: 'pk' },
          { name: 'name', type: 'varchar(120)' },
        ],
      })
      next.entities = list
    } else if (next.diagram_type === 'class') {
      const list = next.types ?? []
      list.push({
        id,
        label,
        kind: 'class',
        sublabel: newSublabel.trim() || undefined,
        row: Math.floor(list.length / 3),
        col: list.length % 3,
        attributes: [{ name: 'id', type: 'string', visibility: 'private' }],
        methods: [{ name: 'execute', parameters: '', returns: 'void', visibility: 'public' }],
      })
      next.types = list
    } else if (next.diagram_type === 'sequence') {
      const list = next.participants ?? []
      list.push({ id, type: newType, label, sublabel: newSublabel.trim() || undefined })
      next.participants = list
    } else if (next.diagram_type === 'lifecycle') {
      const list = next.states ?? []
      list.push({ id, type: 'active', label, sublabel: newSublabel.trim() || undefined })
      next.states = list
    } else {
      const lanes = next.lanes ?? ['Developer']
      const list = next.nodes ?? []
      list.push({ id, lane: lanes[0]!, col: list.length, kind: 'step', label, sublabel: newSublabel.trim() || undefined })
      next.nodes = list
    }

    applyDoc(next)
    setNewLabel('')
    setNewSublabel('')
  }

  const handleAddConnection = () => {
    if (!connectFrom || !connectTo || connectFrom === connectTo) return
    const next = structuredClone(doc)
    const lbl = connectLabel.trim() || undefined
    if (next.diagram_type === 'architecture') {
      next.connections = [...(next.connections ?? []), { from: connectFrom, to: connectTo, label: lbl, variant: 'emphasis' }]
    } else if (next.diagram_type === 'erd') {
      next.relationships = [...(next.relationships ?? []), { from: connectFrom, to: connectTo, label: lbl, cardinality: '1:N' }]
    } else if (next.diagram_type === 'class') {
      next.relations = [...(next.relations ?? []), { from: connectFrom, to: connectTo, kind: 'uses', label: lbl }]
    } else if (next.diagram_type === 'sequence') {
      next.messages = [...(next.messages ?? []), { from: connectFrom, to: connectTo, label: lbl || 'request()', variant: 'emphasis' }]
    } else if (next.diagram_type === 'lifecycle') {
      next.transitions = [...(next.transitions ?? []), { from: connectFrom, to: connectTo, label: lbl }]
    } else {
      next.edges = [...(next.edges ?? []), { from: connectFrom, to: connectTo, label: lbl, variant: 'emphasis' }]
    }
    applyDoc(next)
    setConnectLabel('')
  }

  const handleDeleteNode = (id: string) => {
    const next = structuredClone(doc)
    if (next.components) next.components = next.components.filter((c) => c.id !== id)
    if (next.connections) next.connections = next.connections.filter((c) => c.from !== id && c.to !== id)
    if (next.entities) next.entities = next.entities.filter((e) => e.id !== id)
    if (next.relationships) next.relationships = next.relationships.filter((r) => r.from !== id && r.to !== id)
    if (next.types) next.types = next.types.filter((t) => t.id !== id)
    if (next.relations) next.relations = next.relations.filter((r) => r.from !== id && r.to !== id)
    if (next.participants) next.participants = next.participants.filter((p) => p.id !== id)
    if (next.messages) next.messages = next.messages.filter((m) => m.from !== id && m.to !== id)
    if (next.states) next.states = next.states.filter((s) => s.id !== id)
    if (next.transitions) next.transitions = next.transitions.filter((t) => t.from !== id && t.to !== id)
    if (next.nodes) next.nodes = next.nodes.filter((n) => n.id !== id)
    if (next.edges) next.edges = next.edges.filter((e) => e.from !== id && e.to !== id)
    setSelectedNodeId(null)
    applyDoc(next)
  }

  const slugName = (doc.meta.title || doc.diagram_type).toLowerCase().replace(/[^a-z0-9]+/g, '-')

  const exportSvg = useCallback(() => {
    downloadBlob(new Blob([compiled.svg], { type: 'image/svg+xml;charset=utf-8' }), `${slugName}.svg`)
    onStatusChange?.(`Exported ${slugName}.svg`)
  }, [compiled.svg, onStatusChange, slugName])

  const exportHtml = useCallback(() => {
    const html = buildStandaloneArchifyHtml(doc, compiled.svg)
    downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), `${slugName}.archify.html`)
    onStatusChange?.(`Exported ${slugName}.archify.html`)
  }, [compiled.svg, doc, onStatusChange, slugName])

  const exportJson = useCallback(() => {
    downloadBlob(
      new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }),
      `${slugName}.${doc.diagram_type}.json`,
    )
    onStatusChange?.(`Exported ${slugName}.${doc.diagram_type}.json`)
  }, [doc, onStatusChange, slugName])

  const exportPng = useCallback(() => {
    const img = new Image()
    const svgBlob = new Blob([compiled.svg], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(svgBlob)
    img.onload = () => {
      const scale = 2
      const canvas = document.createElement('canvas')
      canvas.width = compiled.width * scale
      canvas.height = compiled.height * scale
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.scale(scale, scale)
        ctx.drawImage(img, 0, 0)
        canvas.toBlob((blob) => {
          if (blob) downloadBlob(blob, `${slugName}.png`)
          URL.revokeObjectURL(url)
        }, 'image/png')
      }
    }
    img.onerror = () => URL.revokeObjectURL(url)
    img.src = url
  }, [compiled.height, compiled.svg, compiled.width, slugName])

  const headerControls = (
    <div className="flex flex-wrap items-center gap-1.5">
      <button type="button" className={styles.chip} onClick={() => importRef.current?.click()}>
        <FacetedGlyph kind="upload" size={11} className="mr-1 inline" />
        Import JSON
      </button>
      <button type="button" className={styles.chip} onClick={exportJson}>
        JSON
      </button>
      <button type="button" className={styles.chip} onClick={exportSvg}>
        SVG
      </button>
      <button type="button" className={styles.chip} onClick={exportPng}>
        PNG
      </button>
      <button type="button" className={styles.btnPrimary} onClick={exportHtml}>
        <FacetedGlyph kind="download" size={12} onAccent />
        Export HTML
      </button>
    </div>
  )

  return (
    <>
      {toolbarTarget ? createPortal(headerControls, toolbarTarget) : null}
      <input
        ref={importRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          if (f) handleJsonEdit(await f.text())
          e.target.value = ''
        }}
      />

      <div className={styles.studio}>
        {/* LEFT PANE: CONCEPTION BUILDER + ARCHIFY JSON-IR */}
        <aside className={styles.panel} aria-label="Archify conception editor">
          <div className={styles.panelHead}>
            <span className="flex items-center gap-1.5">
              <FacetedGlyph kind="cpu" size={14} />
              Archify Conception IR
            </span>
            <div className={styles.tabs}>
              <button
                type="button"
                className={styles.tabBtn}
                data-active={editorTab === 'visual'}
                onClick={() => setEditorTab('visual')}
              >
                Visual
              </button>
              <button
                type="button"
                className={styles.tabBtn}
                data-active={editorTab === 'json'}
                onClick={() => setEditorTab('json')}
              >
                JSON IR
              </button>
            </div>
          </div>

          <div className={styles.panelBody}>
            {editorTab === 'visual' ? (
              <>
                <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Diagram type (6 Conception Models)
                </div>
                <div className={styles.typeGrid}>
                  {(Object.keys(ARCHIFY_TEMPLATES) as ArchifyDiagramType[]).map((key) => {
                    const tpl = ARCHIFY_TEMPLATES[key]
                    return (
                      <button
                        key={key}
                        type="button"
                        className={styles.typeBtn}
                        data-active={doc.diagram_type === key}
                        onClick={() => switchTemplate(key)}
                      >
                        <span className="text-xs font-bold text-foreground">{tpl.label}</span>
                        <span className="text-[10px] font-semibold text-brand-orange">{tpl.badge}</span>
                      </button>
                    )
                  })}
                </div>

                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-semibold text-muted-foreground">Diagram title</span>
                  <input
                    type="text"
                    value={doc.meta.title}
                    onChange={(e) => applyDoc({ ...doc, meta: { ...doc.meta, title: e.target.value } })}
                    className={styles.input}
                  />
                </label>

                <div className="rounded-xl border border-border/80 bg-background/60 p-2.5 flex flex-col gap-2">
                  <span className="text-[11px] font-bold text-foreground">+ Add node / entity / class</span>
                  <input
                    type="text"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="Name (e.g. AuthService, invoices)"
                    className={styles.input}
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={newSublabel}
                      onChange={(e) => setNewSublabel(e.target.value)}
                      placeholder="Sublabel / role"
                      className={styles.input}
                    />
                    {(doc.diagram_type === 'architecture' || doc.diagram_type === 'sequence') && (
                      <select
                        value={newType}
                        onChange={(e) => setNewType(e.target.value as ArchifyComponent['type'])}
                        className={styles.input}
                      >
                        <option value="backend">Backend</option>
                        <option value="frontend">Frontend</option>
                        <option value="database">Database</option>
                        <option value="security">Security</option>
                        <option value="cloud">Cloud / AI</option>
                        <option value="messagebus">Queue / Bus</option>
                        <option value="external">External</option>
                      </select>
                    )}
                  </div>
                  <button type="button" className={styles.btnPrimary} onClick={handleAddElement}>
                    + Add to diagram
                  </button>
                </div>

                <div className="rounded-xl border border-border/80 bg-background/60 p-2.5 flex flex-col gap-2">
                  <span className="text-[11px] font-bold text-foreground">+ Add connection / relation</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select value={connectFrom} onChange={(e) => setConnectFrom(e.target.value)} className={styles.input}>
                      <option value="">From…</option>
                      {baseCompiled.nodes.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.label}
                        </option>
                      ))}
                    </select>
                    <select value={connectTo} onChange={(e) => setConnectTo(e.target.value)} className={styles.input}>
                      <option value="">To…</option>
                      {baseCompiled.nodes.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={connectLabel}
                      onChange={(e) => setConnectLabel(e.target.value)}
                      placeholder="Edge label (e.g. REST, 1:N, extends)"
                      className={styles.input}
                    />
                    <button type="button" className={styles.chip} onClick={handleAddConnection}>
                      Link
                    </button>
                  </div>
                </div>

                {selectedNode && (
                  <div className="rounded-xl border border-brand-orange/45 bg-brand-orange/10 p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-foreground">Focus: {selectedNode.label}</strong>
                      <div className="flex gap-1">
                        <button type="button" className={styles.chip} onClick={() => setSelectedNodeId(null)}>
                          Clear
                        </button>
                        <button type="button" className={styles.chip} onClick={() => handleDeleteNode(selectedNode.id)}>
                          Delete
                        </button>
                      </div>
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Type: <code>{selectedNode.kind}</code> · Connected edges:{' '}
                      {baseCompiled.edgeLinks.filter((e) => e.from === selectedNode.id || e.to === selectedNode.id).length}
                    </p>
                  </div>
                )}
              </>
            ) : (
              <>
                <p className="text-[11px] text-muted-foreground">
                  Compatible with <strong>tt-a1i/archify</strong> JSON-IR (<code>schema_version: 1</code>). Paste any
                  Archify diagram JSON to render &amp; export locally.
                </p>
                {jsonError && (
                  <p role="alert" className="rounded-lg bg-destructive/15 px-2.5 py-1.5 text-xs font-semibold text-destructive">
                    {jsonError}
                  </p>
                )}
                <textarea
                  value={jsonText}
                  onChange={(e) => handleJsonEdit(e.target.value)}
                  spellCheck={false}
                  aria-label="Archify JSON IR editor"
                  className={styles.jsonArea}
                />
              </>
            )}
          </div>
        </aside>

        {/* RIGHT PANE: INTERACTIVE ARCHIFY VIEWER */}
        <section className={styles.panel} aria-label="Interactive Archify diagram stage">
          <div className={styles.stageToolbar}>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['classic', 'Classic'],
                  ['signal-flow', 'Signal Flow'],
                  ['blueprint', 'Blueprint'],
                  ['editorial', 'Editorial'],
                ] as [ArchifyPreset, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`${styles.chip} ${preset === id ? styles.chipActive : ''}`}
                  onClick={() => setPreset(id)}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                className={styles.chip}
                onClick={() => setCanvasTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              >
                {canvasTheme === 'light' ? 'Dark canvas' : 'Light canvas'}
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Focus node…"
                className={styles.input}
                style={{ width: 132, padding: '4px 8px', fontSize: 11 }}
              />
              <button type="button" className={styles.chip} onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.15).toFixed(2)))}>
                −
              </button>
              <button type="button" className={styles.chip} onClick={() => setZoom(1)}>
                {Math.round(zoom * 100)}%
              </button>
              <button type="button" className={styles.chip} onClick={() => setZoom((z) => Math.min(2, +(z + 0.15).toFixed(2)))}>
                +
              </button>
            </div>
          </div>

          <div className={styles.stageViewport}>
            {doc.meta.views && doc.meta.views.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-muted-foreground">Guided Views:</span>
                <button
                  type="button"
                  className={`${styles.chip} ${activeViewId === null ? styles.chipActive : ''}`}
                  onClick={() => {
                    setActiveViewId(null)
                    setSelectedNodeId(null)
                  }}
                >
                  Full Map
                </button>
                {doc.meta.views.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className={`${styles.chip} ${activeViewId === v.id ? styles.chipActive : ''}`}
                    onClick={() => {
                      setActiveViewId(v.id)
                      setSelectedNodeId(null)
                    }}
                    title={v.note}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            )}

            <div
              className={styles.svgWrap}
              onClick={(e) => {
                const target = (e.target as Element | null)?.closest?.('[data-node-id]')
                if (target) {
                  const id = target.getAttribute('data-node-id')
                  setActiveViewId(null)
                  setSelectedNodeId((prev) => (prev === id ? null : id))
                } else {
                  setSelectedNodeId(null)
                }
              }}
            >
              <div
                className={styles.svgInner}
                style={{
                  width: Math.round(compiled.width * zoom),
                  height: Math.round(compiled.height * zoom),
                  transform: `scale(${zoom})`,
                }}
                dangerouslySetInnerHTML={{ __html: compiled.svg }}
              />
            </div>

            {doc.cards && doc.cards.length > 0 && (
              <div className={styles.cardsGrid}>
                {doc.cards.map((card, idx) => (
                  <div key={idx} className={styles.insightCard}>
                    <div className="mb-1 flex items-center gap-1.5 font-bold text-foreground">
                      <span
                        className="inline-block h-2 w-2 rounded-full"
                        style={{
                          background:
                            card.dot === 'rose'
                              ? '#f43f5e'
                              : card.dot === 'emerald'
                                ? '#10b981'
                                : card.dot === 'cyan'
                                  ? '#06b6d4'
                                  : card.dot === 'violet'
                                    ? '#8b5cf6'
                                    : '#ff6b00',
                        }}
                      />
                      {card.title}
                    </div>
                    <ul className="list-disc pl-4 text-muted-foreground space-y-0.5">
                      {card.items.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </>
  )
}
