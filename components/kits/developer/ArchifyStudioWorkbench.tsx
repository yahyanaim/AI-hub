'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Check,
  Code2,
  Copy,
  Download,
  Maximize2,
  Moon,
  PanelRight,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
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

const STORAGE_KEY = 'aihub-archify-studio-doc:v3'

const MODEL_META: Array<{ id: ArchifyDiagramType; short: string }> = [
  { id: 'architecture', short: 'Architecture' },
  { id: 'erd', short: 'ERD (MCD/MLD)' },
  { id: 'class', short: 'UML Class' },
  { id: 'sequence', short: 'Sequence' },
  { id: 'lifecycle', short: 'Lifecycle' },
  { id: 'workflow', short: 'Workflow' },
]

const AI_PRESET_PROMPTS: Array<{ label: string; type: ArchifyDiagramType; prompt: string }> = [
  {
    label: 'SaaS E-Commerce Microservices (Stripe + Redis + Postgres)',
    type: 'architecture',
    prompt: 'Design a modern SaaS e-commerce system architecture with Next.js frontend, API Gateway, Auth Service, Orders Service, Stripe Payments, Redis Cache, and PostgreSQL database with clear boundaries and connections.',
  },
  {
    label: 'Hospital Management Database ERD (Patients, Doctors, Appointments)',
    type: 'erd',
    prompt: 'Create a clean ERD database schema for a Hospital Management System with patients, doctors, appointments, prescriptions, and billing tables including primary keys, foreign keys, and 1:N relationships.',
  },
  {
    label: 'OAuth2 + JWT Login Sequence Diagram',
    type: 'sequence',
    prompt: 'Create a sequence diagram for OAuth2 PKCE + JWT authentication between Browser Client, Next.js App, Auth Server, and PostgreSQL User DB.',
  },
  {
    label: 'Online Banking UML Class Diagram',
    type: 'class',
    prompt: 'Create a UML Class diagram for an Online Banking system with Account (abstract), CheckingAccount, SavingsAccount, Transaction, and Customer classes with attributes, methods, and inheritance/composition relations.',
  },
]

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
  const [inspectorOpen, setInspectorOpen] = useState(true)
  const [inspectorTab, setInspectorTab] = useState<'inspector' | 'ai' | 'json'>('inspector')
  const [preset, setPreset] = useState<ArchifyPreset>('classic')
  const [canvasTheme, setCanvasTheme] = useState<ArchifyCanvasTheme>('light')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [activeViewId, setActiveViewId] = useState<string | null>(null)
  const [copiedJson, setCopiedJson] = useState(false)

  // Infinite Canvas Pan & Zoom state
  const [zoom, setZoom] = useState(0.82)
  const [pan, setPan] = useState({ x: 32, y: 58 })
  const [isPanning, setIsPanning] = useState(false)

  // Quick Add Node / Edge inputs
  const [newLabel, setNewLabel] = useState('')
  const [newSublabel, setNewSublabel] = useState('')
  const [newType, setNewType] = useState<ArchifyComponent['type']>('backend')
  const [connectFrom, setConnectFrom] = useState('')
  const [connectTo, setConnectTo] = useState('')
  const [connectLabel, setConnectLabel] = useState('')
  const [newAttrName, setNewAttrName] = useState('')
  const [newAttrType, setNewAttrType] = useState('varchar(120)')

  // AI Diagram Generator state
  const [aiPrompt, setAiPrompt] = useState('')
  const [aiLoading, setAiLoading] = useState(false)
  const [aiError, setAiError] = useState('')

  const stageRef = useRef<HTMLDivElement>(null)
  const importRef = useRef<HTMLInputElement>(null)
  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null)
  const nodeDragRef = useRef<{
    id: string
    startClientX: number
    startClientY: number
    origX: number
    origY: number
    moved: boolean
  } | null>(null)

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

  const baseCompiled = useMemo(
    () => compileArchifyDiagram(doc, { preset, theme: canvasTheme }),
    [canvasTheme, doc, preset],
  )

  const focusedIds = useMemo(() => {
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase()
      const hits = baseCompiled.nodes
        .filter(
          (n) =>
            n.label.toLowerCase().includes(q) ||
            n.id.toLowerCase().includes(q) ||
            (n.sublabel?.toLowerCase().includes(q) ?? false),
        )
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

  const fitToViewport = useCallback(
    (w = compiled.width, h = compiled.height) => {
      const el = stageRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      if (rect.width < 100 || rect.height < 100) return
      const padX = 48
      const padTop = 64
      const padBottom = 68
      const availW = Math.max(200, rect.width - padX * 2)
      const availH = Math.max(180, rect.height - padTop - padBottom)
      const nextZoom = Math.min(1.15, Math.max(0.45, Math.min(availW / w, availH / h)))
      const nextX = Math.round((rect.width - w * nextZoom) / 2)
      const nextY = Math.round(padTop + (availH - h * nextZoom) / 2)
      setZoom(Number(nextZoom.toFixed(3)))
      setPan({ x: nextX, y: Math.max(padTop, nextY) })
    },
    [compiled.height, compiled.width],
  )

  // Auto-fit when switching diagram types or initially mounting
  useEffect(() => {
    const id = requestAnimationFrame(() => fitToViewport(compiled.width, compiled.height))
    return () => cancelAnimationFrame(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.diagram_type, inspectorOpen])

  useEffect(() => {
    onStatusChange?.(
      `Archify · ${doc.diagram_type.toUpperCase()} · ${compiled.nodes.length} nodes · ${compiled.edgeLinks.length} links · Drag nodes or pan canvas`,
    )
  }, [compiled.edgeLinks.length, compiled.nodes.length, doc.diagram_type, onStatusChange])

  const switchTemplate = useCallback(
    (type: ArchifyDiagramType) => {
      const tpl = ARCHIFY_TEMPLATES[type]
      setSelectedNodeId(null)
      setActiveViewId(null)
      setSearchQuery('')
      applyDoc(structuredClone(tpl.doc))
      onStatusChange?.(`Loaded ${tpl.label} model`)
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

  // Selected element live editors
  const selectedNode = useMemo(
    () => compiled.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [compiled.nodes, selectedNodeId],
  )

  const selectedArchComp = useMemo(
    () => (doc.diagram_type === 'architecture' ? doc.components?.find((c) => c.id === selectedNodeId) ?? null : null),
    [doc.components, doc.diagram_type, selectedNodeId],
  )

  const selectedErdEntity = useMemo(
    () => (doc.diagram_type === 'erd' ? doc.entities?.find((e) => e.id === selectedNodeId) ?? null : null),
    [doc.diagram_type, doc.entities, selectedNodeId],
  )

  const selectedClassType = useMemo(
    () => (doc.diagram_type === 'class' ? doc.types?.find((t) => t.id === selectedNodeId) ?? null : null),
    [doc.diagram_type, doc.types, selectedNodeId],
  )

  const updateSelectedNodeProps = (patch: { label?: string; sublabel?: string; type?: ArchifyComponent['type'] }) => {
    if (!selectedNodeId) return
    const next = structuredClone(doc)
    if (next.diagram_type === 'architecture' && next.components) {
      next.components = next.components.map((c) =>
        c.id === selectedNodeId
          ? {
              ...c,
              label: patch.label ?? c.label,
              sublabel: patch.sublabel !== undefined ? patch.sublabel || undefined : c.sublabel,
              type: patch.type ?? c.type,
            }
          : c,
      )
    } else if (next.diagram_type === 'erd' && next.entities) {
      next.entities = next.entities.map((e) =>
        e.id === selectedNodeId
          ? { ...e, label: patch.label ?? e.label, tag: patch.sublabel !== undefined ? patch.sublabel || undefined : e.tag }
          : e,
      )
    } else if (next.diagram_type === 'class' && next.types) {
      next.types = next.types.map((t) =>
        t.id === selectedNodeId
          ? { ...t, label: patch.label ?? t.label, sublabel: patch.sublabel !== undefined ? patch.sublabel || undefined : t.sublabel }
          : t,
      )
    } else if (next.diagram_type === 'sequence' && next.participants) {
      next.participants = next.participants.map((p) =>
        p.id === selectedNodeId
          ? { ...p, label: patch.label ?? p.label, sublabel: patch.sublabel !== undefined ? patch.sublabel || undefined : p.sublabel }
          : p,
      )
    } else if (next.diagram_type === 'lifecycle' && next.states) {
      next.states = next.states.map((s) =>
        s.id === selectedNodeId
          ? { ...s, label: patch.label ?? s.label, sublabel: patch.sublabel !== undefined ? patch.sublabel || undefined : s.sublabel }
          : s,
      )
    } else if (next.diagram_type === 'workflow' && next.nodes) {
      next.nodes = next.nodes.map((n) =>
        n.id === selectedNodeId
          ? { ...n, label: patch.label ?? n.label, sublabel: patch.sublabel !== undefined ? patch.sublabel || undefined : n.sublabel }
          : n,
      )
    }
    applyDoc(next)
  }

  const addErdColumn = () => {
    if (!selectedErdEntity || !newAttrName.trim()) return
    const next = structuredClone(doc)
    if (next.entities) {
      next.entities = next.entities.map((e) =>
        e.id === selectedErdEntity.id
          ? { ...e, attributes: [...e.attributes, { name: newAttrName.trim(), type: newAttrType.trim() || 'text' }] }
          : e,
      )
      applyDoc(next)
      setNewAttrName('')
    }
  }

  const removeErdColumn = (colName: string) => {
    if (!selectedErdEntity) return
    const next = structuredClone(doc)
    if (next.entities) {
      next.entities = next.entities.map((e) =>
        e.id === selectedErdEntity.id
          ? { ...e, attributes: e.attributes.filter((a) => a.name !== colName) }
          : e,
      )
      applyDoc(next)
    }
  }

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
        pos: [80 + col * 210, 100 + row * 120],
        size: [148, 60],
      })
      next.components = list
    } else if (next.diagram_type === 'erd') {
      const list = next.entities ?? []
      list.push({
        id,
        label,
        tag: newSublabel.trim() || 'table',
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
    setSelectedNodeId(id)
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

  // AI Architecture / ERD / UML Generator via free /api/kits/code-ai
  const handleAiGenerate = async (promptOverride?: string, targetType?: ArchifyDiagramType) => {
    const goal = (promptOverride ?? aiPrompt).trim()
    if (goal.length < 4 || aiLoading) return
    const desiredType = targetType ?? doc.diagram_type
    setAiLoading(true)
    setAiError('')
    try {
      const schemaExample = JSON.stringify(ARCHIFY_TEMPLATES[desiredType].doc)
      const res = await fetch('/api/kits/code-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate',
          modelPreference: 'deepseek',
          filename: `diagram.${desiredType}.json`,
          language: 'json',
          code: schemaExample.slice(0, 6000),
          prompt: `Generate a valid tt-a1i/archify JSON-IR document (schema_version: 1, diagram_type: "${desiredType}") matching the exact JSON structure shown in the file for this system:\n"${goal}"\nReturn ONLY a single \`\`\`json code block with clean realistic nodes, positions/rows/cols (no overlapping coordinates), and meaningful connections.`,
        }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        reply?: string
        codeBlock?: { code?: string } | null
        error?: string
      }
      if (!res.ok) throw new Error(data.error || `AI request failed (${res.status})`)
      const rawJson = data.codeBlock?.code || data.reply || ''
      const start = rawJson.indexOf('{')
      const end = rawJson.lastIndexOf('}')
      if (start < 0 || end <= start) throw new Error('AI did not return valid Archify JSON.')
      const parsed = JSON.parse(rawJson.slice(start, end + 1)) as ArchifyDocument
      if (!parsed.diagram_type || !parsed.meta?.title) {
        throw new Error('Generated JSON is missing diagram_type or meta.title.')
      }
      setSelectedNodeId(null)
      setActiveViewId(null)
      applyDoc(parsed)
      setAiPrompt('')
      setTimeout(() => fitToViewport(), 80)
      onStatusChange?.(`AI generated ${parsed.meta.title}`)
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate diagram.')
    } finally {
      setAiLoading(false)
    }
  }

  // Interactive Canvas Pointer Handlers (Drag Nodes directly + Pan Canvas!)
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input, select')) return
    const nodeEl = (e.target as Element | null)?.closest?.('[data-node-id]')
    const nodeId = nodeEl?.getAttribute('data-node-id')

    if (nodeId && doc.diagram_type === 'architecture') {
      const comp = doc.components?.find((c) => c.id === nodeId)
      const compiledNode = compiled.nodes.find((n) => n.id === nodeId)
      const startX = comp?.pos?.[0] ?? compiledNode?.x ?? 100
      const startY = comp?.pos?.[1] ?? compiledNode?.y ?? 100
      e.currentTarget.setPointerCapture(e.pointerId)
      nodeDragRef.current = {
        id: nodeId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: startX,
        origY: startY,
        moved: false,
      }
      return
    }

    if (nodeId) {
      setActiveViewId(null)
      setSelectedNodeId((prev) => (prev === nodeId ? null : nodeId))
      setInspectorOpen(true)
      setInspectorTab('inspector')
      return
    }

    e.currentTarget.setPointerCapture(e.pointerId)
    setIsPanning(true)
    panDragRef.current = { startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y }
  }

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (nodeDragRef.current) {
      const drag = nodeDragRef.current
      const dx = (e.clientX - drag.startClientX) / zoom
      const dy = (e.clientY - drag.startClientY) / zoom
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true
      if (!drag.moved) return
      const nx = Math.max(24, Math.round((drag.origX + dx) / 8) * 8)
      const ny = Math.max(54, Math.round((drag.origY + dy) / 8) * 8)
      setDoc((prev) => {
        if (!prev.components) return prev
        return {
          ...prev,
          components: prev.components.map((c) => (c.id === drag.id ? { ...c, pos: [nx, ny] } : c)),
        }
      })
      return
    }
    if (panDragRef.current) {
      const p = panDragRef.current
      setPan({ x: p.origX + (e.clientX - p.startX), y: p.origY + (e.clientY - p.startY) })
    }
  }

  const handleStagePointerUp = () => {
    if (nodeDragRef.current) {
      const drag = nodeDragRef.current
      nodeDragRef.current = null
      if (!drag.moved) {
        setActiveViewId(null)
        setSelectedNodeId((prev) => (prev === drag.id ? null : drag.id))
        setInspectorOpen(true)
        setInspectorTab('inspector')
      } else {
        setJsonText(JSON.stringify(doc, null, 2))
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(doc))
        } catch {}
      }
    }
    if (panDragRef.current) {
      panDragRef.current = null
      setIsPanning(false)
    }
  }

  const slugName = (doc.meta.title || doc.diagram_type).toLowerCase().replace(/[^a-z0-9]+/g, '-')

  const exportSvg = useCallback(() => {
    downloadBlob(new Blob([compiled.svg], { type: 'image/svg+xml;charset=utf-8' }), `${slugName}.svg`)
  }, [compiled.svg, slugName])

  const exportHtml = useCallback(() => {
    const html = buildStandaloneArchifyHtml(doc, compiled.svg)
    downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), `${slugName}.archify.html`)
  }, [compiled.svg, doc, slugName])

  const exportJson = useCallback(() => {
    downloadBlob(new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }), `${slugName}.${doc.diagram_type}.json`)
  }, [doc, slugName])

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
        <Upload size={11} />
        Import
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
        <Download size={12} />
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
        {/* Top 44px Model & Style Toolbar */}
        <div className={styles.topBar}>
          <div className={styles.modelStrip} role="tablist" aria-label="Archify Conception Models">
            {MODEL_META.map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={doc.diagram_type === m.id}
                className={`${styles.modelBtn} ${doc.diagram_type === m.id ? styles.modelBtnActive : ''}`}
                onClick={() => switchTemplate(m.id)}
              >
                {m.short}
              </button>
            ))}
          </div>

          <div className={styles.topControls}>
            <select
              aria-label="Visual style preset"
              value={preset}
              onChange={(e) => setPreset(e.target.value as ArchifyPreset)}
              className={styles.selectPill}
            >
              <option value="classic">Style: Classic</option>
              <option value="signal-flow">Style: Signal Flow</option>
              <option value="blueprint">Style: Blueprint</option>
              <option value="editorial">Style: Editorial</option>
            </select>
            <button
              type="button"
              className={styles.chip}
              title="Toggle Canvas Light/Dark"
              onClick={() => setCanvasTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            >
              {canvasTheme === 'light' ? <Moon size={12} /> : <Sun size={12} />}
              {canvasTheme === 'light' ? 'Dark' : 'Light'}
            </button>
            <button
              type="button"
              className={styles.btnPrimary}
              onClick={() => {
                setInspectorOpen(true)
                setInspectorTab('ai')
              }}
            >
              <Sparkles size={12} />
              AI Generate
            </button>
            <button
              type="button"
              className={`${styles.chip} ${inspectorOpen ? styles.chipActive : ''}`}
              title="Toggle Right Inspector"
              aria-label="Toggle Right Inspector"
              onClick={() => setInspectorOpen((v) => !v)}
            >
              <PanelRight size={13} />
            </button>
          </div>
        </div>

        {/* Main Infinite Canvas + Collapsible Inspector */}
        <div className={styles.bodySplit}>
          <section
            ref={stageRef}
            aria-label="Interactive Archify infinite canvas"
            className={`${styles.canvasStage} ${canvasTheme === 'dark' ? styles.canvasStageDark : ''} ${isPanning ? styles.canvasStageGrabbing : ''}`}
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={handleStagePointerUp}
            onPointerCancel={handleStagePointerUp}
            onWheel={(e) => {
              if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
                e.preventDefault()
                setZoom((z) => Number(Math.min(2.2, Math.max(0.35, z * (e.deltaY > 0 ? 0.92 : 1.08))).toFixed(3)))
              }
            }}
          >
            {/* Floating Guided Views & Focus Search */}
            <div className={styles.floatingTopLeft}>
              {doc.meta.views && doc.meta.views.length > 0 ? (
                <div className={styles.floatingGroup}>
                  <button
                    type="button"
                    className={`${styles.chip} ${activeViewId === null && !selectedNodeId ? styles.chipActive : ''}`}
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
              ) : (
                <div />
              )}

              <div className={styles.floatingGroup}>
                <Search size={12} className="ml-1.5 text-muted-foreground" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Highlight node…"
                  className={styles.input}
                  style={{ width: 138, border: 'none', background: 'transparent', padding: '3px 6px' }}
                />
              </div>
            </div>

            {/* Panned & Zoomed SVG Diagram */}
            <div
              className={styles.canvasTransform}
              style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
            >
              <div
                className={styles.canvasSvgHost}
                style={{ width: compiled.width, height: compiled.height }}
                dangerouslySetInnerHTML={{ __html: compiled.svg }}
              />
            </div>

            {/* Floating Bottom-Center Canvas Zoom & Fit Dock */}
            <div className={styles.floatingBottom}>
              <button
                type="button"
                className={styles.chip}
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Number(Math.max(0.35, z - 0.12).toFixed(2)))}
              >
                <ZoomOut size={12} />
              </button>
              <button type="button" className={styles.chip} onClick={() => fitToViewport()}>
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                className={styles.chip}
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Number(Math.min(2.2, z + 0.12).toFixed(2)))}
              >
                <ZoomIn size={12} />
              </button>
              <div className={styles.dockDivider} />
              <button type="button" className={styles.chip} onClick={() => fitToViewport()}>
                <Maximize2 size={12} />
                Fit
              </button>
              <button
                type="button"
                className={`${styles.chip} ${styles.chipActive}`}
                onClick={() => {
                  setInspectorOpen(true)
                  setInspectorTab('inspector')
                }}
              >
                <Plus size={12} />
                Add Node
              </button>
            </div>
          </section>

          {/* Right Collapsible Inspector / AI Generator / JSON-IR Drawer */}
          {inspectorOpen && (
            <aside className={styles.inspector} aria-label="Archify Inspector and JSON IR">
              <div className={styles.inspectorTabs}>
                <button
                  type="button"
                  className={styles.tabBtn}
                  data-active={inspectorTab === 'inspector'}
                  onClick={() => setInspectorTab('inspector')}
                >
                  <SlidersHorizontal size={12} />
                  Inspector
                </button>
                <button
                  type="button"
                  className={styles.tabBtn}
                  data-active={inspectorTab === 'ai'}
                  onClick={() => setInspectorTab('ai')}
                >
                  <Sparkles size={12} />
                  AI Build
                </button>
                <button
                  type="button"
                  className={styles.tabBtn}
                  data-active={inspectorTab === 'json'}
                  onClick={() => setInspectorTab('json')}
                >
                  <Code2 size={12} />
                  JSON IR
                </button>
              </div>

              <div className={styles.inspectorBody}>
                {inspectorTab === 'inspector' && (
                  <>
                    {/* Selected Node Live Property Editor */}
                    {selectedNode ? (
                      <div className={styles.sectionCard} style={{ borderColor: 'rgba(255, 107, 0, 0.45)' }}>
                        <div className={styles.sectionTitle}>
                          <span style={{ color: '#e05300' }}>Selected: {selectedNode.label}</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              className={styles.chip}
                              onClick={() => setSelectedNodeId(null)}
                            >
                              Done
                            </button>
                            <button
                              type="button"
                              className={styles.chip}
                              title="Delete node"
                              onClick={() => handleDeleteNode(selectedNode.id)}
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>

                        <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">
                          <span>Label</span>
                          <input
                            type="text"
                            value={selectedNode.label}
                            onChange={(e) => updateSelectedNodeProps({ label: e.target.value })}
                            className={styles.input}
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">
                          <span>Sublabel / Role</span>
                          <input
                            type="text"
                            value={selectedNode.sublabel ?? ''}
                            onChange={(e) => updateSelectedNodeProps({ sublabel: e.target.value })}
                            className={styles.input}
                          />
                        </label>

                        {selectedArchComp && (
                          <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">
                            <span>Layer / Kind</span>
                            <select
                              value={selectedArchComp.type}
                              onChange={(e) => updateSelectedNodeProps({ type: e.target.value as ArchifyComponent['type'] })}
                              className={styles.input}
                            >
                              <option value="frontend">Frontend</option>
                              <option value="backend">Backend</option>
                              <option value="database">Database</option>
                              <option value="security">Security</option>
                              <option value="cloud">Cloud / AI</option>
                              <option value="messagebus">Queue / Bus</option>
                              <option value="external">External</option>
                            </select>
                          </label>
                        )}

                        {selectedErdEntity && (
                          <div className="mt-1 flex flex-col gap-1.5">
                            <span className="text-[11px] font-bold text-muted-foreground">
                              Columns ({selectedErdEntity.attributes.length})
                            </span>
                            {selectedErdEntity.attributes.map((attr) => (
                              <div key={attr.name} className="flex items-center justify-between rounded-lg bg-card px-2 py-1 text-[11px]">
                                <span className="font-mono">
                                  <strong>{attr.name}</strong>: {attr.type}
                                </span>
                                <button
                                  type="button"
                                  className="text-muted-foreground hover:text-destructive"
                                  onClick={() => removeErdColumn(attr.name)}
                                >
                                  <Trash2 size={11} />
                                </button>
                              </div>
                            ))}
                            <div className="flex gap-1">
                              <input
                                type="text"
                                placeholder="column_name"
                                value={newAttrName}
                                onChange={(e) => setNewAttrName(e.target.value)}
                                className={styles.input}
                              />
                              <input
                                type="text"
                                placeholder="type"
                                value={newAttrType}
                                onChange={(e) => setNewAttrType(e.target.value)}
                                className={styles.input}
                                style={{ width: 92 }}
                              />
                              <button type="button" className={styles.chip} onClick={addErdColumn}>
                                +
                              </button>
                            </div>
                          </div>
                        )}

                        {selectedClassType && (
                          <p className="text-[11px] text-muted-foreground">
                            Kind: <code>{selectedClassType.kind}</code> · Attributes:{' '}
                            {selectedClassType.attributes?.length ?? 0} · Methods:{' '}
                            {selectedClassType.methods?.length ?? 0}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className={styles.sectionCard}>
                        <div className={styles.sectionTitle}>Diagram Metadata</div>
                        <input
                          type="text"
                          value={doc.meta.title}
                          onChange={(e) => applyDoc({ ...doc, meta: { ...doc.meta, title: e.target.value } })}
                          placeholder="Diagram title"
                          className={styles.input}
                        />
                        <input
                          type="text"
                          value={doc.meta.subtitle ?? ''}
                          onChange={(e) =>
                            applyDoc({ ...doc, meta: { ...doc.meta, subtitle: e.target.value || undefined } })
                          }
                          placeholder="Subtitle (optional)"
                          className={styles.input}
                        />
                      </div>
                    )}

                    {/* Quick Add Element */}
                    <div className={styles.sectionCard}>
                      <div className={styles.sectionTitle}>Add Node / Entity / Class</div>
                      <input
                        type="text"
                        value={newLabel}
                        onChange={(e) => setNewLabel(e.target.value)}
                        placeholder="Name (e.g. PaymentService, orders)"
                        className={styles.input}
                      />
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="text"
                          value={newSublabel}
                          onChange={(e) => setNewSublabel(e.target.value)}
                          placeholder="Sublabel"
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
                        <Plus size={12} />
                        Add to Canvas
                      </button>
                    </div>

                    {/* Quick Connect Two Nodes */}
                    <div className={styles.sectionCard}>
                      <div className={styles.sectionTitle}>Connect Elements</div>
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
                          placeholder="Label (e.g. REST, 1:N, extends)"
                          className={styles.input}
                        />
                        <button type="button" className={styles.chip} onClick={handleAddConnection}>
                          Link
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {inspectorTab === 'ai' && (
                  <>
                    <div className={styles.sectionCard}>
                      <div className={styles.sectionTitle}>
                        <span>AI Architecture Generator</span>
                        <span className="text-[10px] text-brand-orange">Free</span>
                      </div>
                      <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                        Describe your system, database schema (MCD/MLD), UML classes, or sequence flow in English,
                        Arabic, or French — Archify compiles it straight onto the interactive canvas.
                      </p>
                      <textarea
                        rows={4}
                        value={aiPrompt}
                        onChange={(e) => setAiPrompt(e.target.value)}
                        placeholder={`Describe your ${doc.diagram_type} diagram…`}
                        className={styles.input}
                        disabled={aiLoading}
                      />
                      {aiError && (
                        <p className="rounded-lg bg-destructive/15 px-2.5 py-1.5 text-[11px] font-semibold text-destructive">
                          {aiError}
                        </p>
                      )}
                      <button
                        type="button"
                        disabled={aiLoading || aiPrompt.trim().length < 4}
                        className={styles.btnPrimary}
                        onClick={() => void handleAiGenerate()}
                      >
                        <Sparkles size={12} />
                        {aiLoading ? 'Generating Archify IR…' : `Generate ${doc.diagram_type.toUpperCase()} Diagram`}
                      </button>
                    </div>

                    <div className={styles.sectionCard}>
                      <div className={styles.sectionTitle}>1-Click Starter Prompts</div>
                      {AI_PRESET_PROMPTS.map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          disabled={aiLoading}
                          className={styles.promptChip}
                          onClick={() => void handleAiGenerate(item.prompt, item.type)}
                        >
                          <div className="font-semibold">{item.label}</div>
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {inspectorTab === 'json' && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-muted-foreground">
                        tt-a1i/archify JSON-IR v1
                      </span>
                      <button
                        type="button"
                        className={styles.chip}
                        onClick={() => {
                          void navigator.clipboard?.writeText(jsonText)
                          setCopiedJson(true)
                          setTimeout(() => setCopiedJson(false), 1500)
                        }}
                      >
                        {copiedJson ? <Check size={11} /> : <Copy size={11} />}
                        {copiedJson ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    {jsonError && (
                      <p role="alert" className="rounded-lg bg-destructive/15 px-2.5 py-1.5 text-[11px] font-semibold text-destructive">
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
          )}
        </div>
      </div>
    </>
  )
}
