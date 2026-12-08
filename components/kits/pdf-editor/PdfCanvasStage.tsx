'use client'

import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { PdfEditorObject, PdfEditorPage, PdfEditorFormField } from '@/lib/kits/pdf-editor'
import styles from './pdf-editor.module.css'

export type PdfTool = 'select' | 'edit-text' | 'forms' | 'eraser' | PdfEditorObject['kind']
export type PdfObjectStyle = Pick<
  PdfEditorObject,
  'color' | 'fill' | 'fontSize' | 'fontFamily' | 'strokeWidth' | 'opacity' | 'bold' | 'italic'
>
export type PendingPdfImage = {
  dataUrl: string
  width: number
  height: number
  signature?: boolean
}
type Point = { x: number; y: number }
type TextRegion = Point & { text: string; width: number; height: number; fontSize: number }
type Gesture = {
  mode: 'draw' | 'move' | 'resize'
  start: Point
  current: Point
  points: Point[]
  originals: PdfEditorObject[]
  object?: PdfEditorObject
}

export function movePdfObject(object: PdfEditorObject, dx: number, dy: number): PdfEditorObject {
  return {
    ...object,
    x: object.x + dx,
    y: object.y + dy,
    points: object.points?.map((point) => ({ x: point.x + dx, y: point.y + dy })),
  }
}

function ObjectArt({ object }: { object: PdfEditorObject }) {
  const { x, y, width, height, color = '#ff6b00', opacity = 1, strokeWidth = 2 } = object
  const common = { stroke: color, strokeWidth, opacity, fill: object.fill || 'none' }
  if (object.kind === 'text' || object.kind === 'replace-text') {
    const size = object.fontSize || 14
    const font =
      object.fontFamily === 'Times'
        ? 'Times New Roman, serif'
        : object.fontFamily === 'Courier'
          ? 'Courier New, monospace'
          : 'Arial, sans-serif'
    return (
      <g opacity={opacity}>
        {object.kind === 'replace-text' && (
          <rect x={x} y={y} width={width} height={height} fill={object.background || '#ffffff'} />
        )}
        <text
          x={x}
          y={y + size}
          fill={color}
          fontSize={size}
          fontFamily={font}
          fontWeight={object.bold ? 'bold' : 'normal'}
          fontStyle={object.italic ? 'italic' : 'normal'}
        >
          {(object.text || '').split('\n').map((line, index) => (
            <tspan key={index} x={x} dy={index ? size * 1.25 : 0}>
              {line || ' '}
            </tspan>
          ))}
        </text>
      </g>
    )
  }
  if (object.kind === 'image' || object.kind === 'signature')
    return object.dataUrl ? (
      <image
        href={object.dataUrl}
        x={x}
        y={y}
        width={width}
        height={height}
        opacity={opacity}
        preserveAspectRatio="none"
      />
    ) : null
  if (object.kind === 'pen' || object.kind === 'marker')
    return (
      <polyline
        points={object.points?.map((p) => `${p.x},${p.y}`).join(' ')}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        opacity={object.kind === 'marker' ? Math.min(opacity, 0.35) : opacity}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    )
  if (object.kind === 'line' || object.kind === 'arrow') {
    const a = object.points?.[0] || { x, y }
    const b = object.points?.[1] || { x: x + width, y: y + height }
    const angle = Math.atan2(b.y - a.y, b.x - a.x),
      length = Math.max(8, strokeWidth * 4)
    return (
      <g
        stroke={color}
        strokeWidth={strokeWidth}
        opacity={opacity}
        fill="none"
        strokeLinecap="round"
      >
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
        {object.kind === 'arrow' && (
          <path
            d={`M ${b.x - length * Math.cos(angle - Math.PI / 6)} ${b.y - length * Math.sin(angle - Math.PI / 6)} L ${b.x} ${b.y} L ${b.x - length * Math.cos(angle + Math.PI / 6)} ${b.y - length * Math.sin(angle + Math.PI / 6)}`}
          />
        )}
      </g>
    )
  }
  if (object.kind === 'ellipse')
    return (
      <ellipse cx={x + width / 2} cy={y + height / 2} rx={width / 2} ry={height / 2} {...common} />
    )
  if (object.kind === 'underline' || object.kind === 'strike')
    return (
      <line
        x1={x}
        y1={y + (object.kind === 'underline' ? height : height / 2)}
        x2={x + width}
        y2={y + (object.kind === 'underline' ? height : height / 2)}
        stroke={color}
        strokeWidth={strokeWidth}
        opacity={opacity}
      />
    )
  if (object.kind === 'redact')
    return <rect x={x} y={y} width={width} height={height} fill="#000000" />
  if (object.kind === 'highlight')
    return (
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        fill={color}
        opacity={Math.min(opacity, 0.35)}
      />
    )
  if (object.kind === 'comment')
    return (
      <g>
        <rect x={x} y={y} width={width} height={height} rx={3} fill="#fff2a8" stroke={color} />
        <text x={x + 4} y={y + 14} fill="#3d3300" fontSize={10}>
          {(object.text || 'Comment').slice(0, 45)}
        </text>
      </g>
    )
  if (object.kind === 'link')
    return (
      <g>
        <rect
          x={x}
          y={y}
          width={width}
          height={height}
          fill={color}
          fillOpacity={0.08}
          stroke={color}
          strokeDasharray="4 3"
        />
        <text x={x + 4} y={y + 13} fontSize={10} fill={color}>
          Link
        </text>
      </g>
    )
  return <rect x={x} y={y} width={width} height={height} {...common} />
}

export function PdfPageCanvas({
  pdf,
  page,
  scale = 1,
  thumbnail = false,
}: {
  pdf: PDFDocumentProxy | null
  page: PdfEditorPage
  scale?: number
  thumbnail?: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [visible, setVisible] = useState(!thumbnail)
  useEffect(() => {
    if (!thumbnail || !canvas.current) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { rootMargin: '160px' },
    )
    observer.observe(canvas.current)
    return () => observer.disconnect()
  }, [thumbnail])
  useEffect(() => {
    let stopped = false
    let task: { cancel: () => void; promise: Promise<unknown> } | undefined
    const target = canvas.current
    if (!target) return
    if (page.sourceIndex === null || !pdf || !visible) {
      const placeholderScale = Math.min(scale, 4096 / Math.max(page.width, page.height))
      target.width = Math.max(1, Math.ceil(page.width * placeholderScale))
      target.height = Math.max(1, Math.ceil(page.height * placeholderScale))
      const context = target.getContext('2d')
      if (context) {
        context.fillStyle = '#fff'
        context.fillRect(0, 0, target.width, target.height)
      }
      return
    }
    void pdf
      .getPage(page.sourceIndex + 1)
      .then(async (source) => {
        if (stopped) return
        const ratio = thumbnail ? 1 : Math.min(window.devicePixelRatio || 1, 2)
        const renderScale = Math.min(scale * ratio, 4096 / Math.max(page.width, page.height))
        const viewport = source.getViewport({ scale: renderScale, rotation: 0 })
        target.width = viewport.width
        target.height = viewport.height
        const context = target.getContext('2d')
        if (!context) return
        task = source.render({ canvasContext: context, viewport })
        await task.promise
      })
      .catch(() => {})
    return () => {
      stopped = true
      task?.cancel()
    }
  }, [pdf, page.sourceIndex, page.width, page.height, scale, visible, thumbnail])
  return (
    <canvas
      ref={canvas}
      className={styles.pageCanvas}
      aria-label={thumbnail ? 'Page thumbnail' : 'Original PDF page'}
    />
  )
}

export function PdfCanvasStage({
  pdf,
  page,
  scale,
  tool,
  selected,
  settings,
  pendingImage,
  onImagePlaced,
  onSelect,
  onAdd,
  onUpdate,
  onDelete,
  forms,
  formValues,
  onFormChange,
  search,
}: {
  pdf: PDFDocumentProxy | null
  page: PdfEditorPage
  scale: number
  tool: PdfTool
  selected: string[]
  settings: PdfObjectStyle
  pendingImage: PendingPdfImage | null
  onImagePlaced: () => void
  onSelect: (ids: string[]) => void
  onAdd: (object: PdfEditorObject) => void
  onUpdate: (objects: PdfEditorObject[]) => void
  onDelete: (ids: string[]) => void
  forms: PdfEditorFormField[]
  formValues: Record<string, string | boolean | string[]>
  onFormChange: (name: string, value: string | boolean | string[]) => void
  search: string
}) {
  const svg = useRef<SVGSVGElement>(null)
  const [gesture, setGesture] = useState<Gesture | null>(null)
  const gestureRef = useRef<Gesture | null>(null)
  const [textRegions, setTextRegions] = useState<TextRegion[]>([])
  useEffect(() => {
    let stopped = false
    setTextRegions([])
    if (!pdf || page.sourceIndex === null) return
    void pdf
      .getPage(page.sourceIndex + 1)
      .then((source) => source.getTextContent())
      .then((content) => {
        if (stopped) return
        setTextRegions(
          content.items.flatMap((item) => {
            if (!('str' in item) || !item.str.trim()) return []
            const size = Math.max(4, Math.hypot(item.transform[0], item.transform[1]))
            return [
              {
                text: item.str,
                x: item.transform[4] - page.origin.x,
                y: page.height - (item.transform[5] - page.origin.y) - size * 0.85,
                width: Math.max(4, item.width),
                height: Math.max(size * 1.2, item.height),
                fontSize: size,
              },
            ]
          }),
        )
      })
      .catch(() => {})
    return () => {
      stopped = true
    }
  }, [pdf, page.sourceIndex, page.height, page.origin.x, page.origin.y])
  const point = (event: PointerEvent<SVGElement>): Point => {
    const element = svg.current!,
      p = element.createSVGPoint()
    p.x = event.clientX
    p.y = event.clientY
    const transformed = p.matrixTransform(element.getScreenCTM()!.inverse())
    return {
      x: Math.max(0, Math.min(page.width, transformed.x)),
      y: Math.max(0, Math.min(page.height, transformed.y)),
    }
  }
  const begin = (event: PointerEvent<SVGElement>, next: Gesture) => {
    event.preventDefault()
    event.stopPropagation()
    svg.current?.setPointerCapture(event.pointerId)
    gestureRef.current = next
    setGesture(next)
  }
  const objectAt = (start: Point, end: Point, points: Point[]): PdfEditorObject => {
    const x = Math.min(start.x, end.x),
      y = Math.min(start.y, end.y)
    const drawingPoints = tool === 'pen' || tool === 'marker' ? points : [start, end]
    const minX = Math.min(...drawingPoints.map((p) => p.x)),
      maxX = Math.max(...drawingPoints.map((p) => p.x)),
      minY = Math.min(...drawingPoints.map((p) => p.y)),
      maxY = Math.max(...drawingPoints.map((p) => p.y))
    return {
      id: crypto.randomUUID(),
      kind: tool as PdfEditorObject['kind'],
      ...settings,
      x: tool === 'pen' || tool === 'marker' ? minX : x,
      y: tool === 'pen' || tool === 'marker' ? minY : y,
      width: Math.max(
        2,
        tool === 'pen' || tool === 'marker' ? maxX - minX : Math.abs(end.x - start.x),
      ),
      height: Math.max(
        2,
        tool === 'pen' || tool === 'marker' ? maxY - minY : Math.abs(end.y - start.y),
      ),
      points: drawingPoints,
      ...(tool === 'link' ? { url: 'https://example.com' } : {}),
    }
  }
  const draft =
    gesture?.mode === 'draw' ? objectAt(gesture.start, gesture.current, gesture.points) : null
  const displayed = page.objects.map((object) => {
    if (!gesture || !selected.includes(object.id) || gesture.mode === 'draw') return object
    const original = gesture.originals.find((item) => item.id === object.id)!
    const dx = gesture.current.x - gesture.start.x,
      dy = gesture.current.y - gesture.start.y
    if (gesture.mode === 'move') return movePdfObject(original, dx, dy)
    const width = Math.max(4, original.width + dx),
      height = Math.max(4, original.height + dy)
    return {
      ...original,
      width,
      height,
      points: original.points?.map((p) => ({
        x: original.x + ((p.x - original.x) * width) / Math.max(1, original.width),
        y: original.y + ((p.y - original.y) * height) / Math.max(1, original.height),
      })),
    }
  })
  const quarterTurn = Math.abs(page.rotation % 180) === 90
  return (
    <div
      className={styles.paperBounds}
      style={{
        width: (quarterTurn ? page.height : page.width) * scale,
        height: (quarterTurn ? page.width : page.height) * scale,
      }}
    >
      <div
        className={styles.paper}
        style={{
          width: page.width * scale,
          height: page.height * scale,
          left: (((quarterTurn ? page.height : page.width) - page.width) * scale) / 2,
          top: (((quarterTurn ? page.width : page.height) - page.height) * scale) / 2,
          transform: `rotate(${page.rotation}deg)`,
        }}
      >
        <PdfPageCanvas pdf={pdf} page={page} scale={scale} />
        <svg
          ref={svg}
          className={styles.overlay}
          viewBox={`0 0 ${page.width} ${page.height}`}
          tabIndex={0}
          aria-label="PDF editing canvas"
          role="application"
          style={{
            cursor:
              tool === 'select'
                ? 'default'
                : tool === 'text' || tool === 'edit-text'
                  ? 'text'
                  : 'crosshair',
            touchAction: 'none',
          }}
          onPointerDown={(event) => {
            if (event.button !== 0) return
            const p = point(event)
            if (
              tool === 'select' ||
              tool === 'eraser' ||
              tool === 'forms' ||
              tool === 'edit-text'
            ) {
              onSelect([])
              return
            }
            if (pendingImage) {
              const width = Math.min(180, page.width - p.x),
                height = (width * pendingImage.height) / pendingImage.width
              const object: PdfEditorObject = {
                id: crypto.randomUUID(),
                kind: pendingImage.signature ? 'signature' : 'image',
                x: p.x,
                y: p.y,
                width,
                height,
                dataUrl: pendingImage.dataUrl,
                opacity: 1,
              }
              onAdd(object)
              onSelect([object.id])
              onImagePlaced()
              return
            }
            if (tool === 'text' || tool === 'comment') {
              const object: PdfEditorObject = {
                id: crypto.randomUUID(),
                kind: tool,
                x: p.x,
                y: p.y,
                width: Math.min(tool === 'comment' ? 160 : 220, page.width - p.x),
                height: tool === 'comment' ? 36 : (settings.fontSize || 14) * 1.4,
                text: tool === 'comment' ? 'Comment' : 'Text',
                ...settings,
              }
              onAdd(object)
              onSelect([object.id])
              return
            }
            begin(event, { mode: 'draw', start: p, current: p, points: [p], originals: [] })
          }}
          onPointerMove={(event) => {
            const current = gestureRef.current
            if (!current) return
            const p = point(event)
            const next = {
              ...current,
              current: p,
              points: current.points.length < 6000 ? [...current.points, p] : current.points,
            }
            gestureRef.current = next
            setGesture(next)
          }}
          onPointerUp={() => {
            const current = gestureRef.current
            if (!current) return
            if (current.mode === 'draw') {
              const object = objectAt(current.start, current.current, current.points)
              onAdd(object)
              onSelect([object.id])
            } else onUpdate(displayed.filter((object) => selected.includes(object.id)))
            gestureRef.current = null
            setGesture(null)
          }}
          onPointerCancel={() => {
            gestureRef.current = null
            setGesture(null)
          }}
        >
          <rect x={0} y={0} width={page.width} height={page.height} fill="transparent" />
          {search &&
            textRegions
              .filter((region) => region.text.toLowerCase().includes(search.toLowerCase()))
              .map((region, index) => (
                <rect
                  key={`search-${index}`}
                  x={region.x}
                  y={region.y}
                  width={region.width}
                  height={region.height}
                  fill="#fbbf24"
                  opacity={0.4}
                  pointerEvents="none"
                />
              ))}
          {displayed.map((object) => (
            <g
              key={object.id}
              data-pdf-object={object.id}
              onPointerDown={(event) => {
                if (tool === 'eraser') {
                  if (object.kind === 'pen' || object.kind === 'marker') onDelete([object.id])
                  event.stopPropagation()
                  return
                }
                if (tool !== 'select') return
                const ids = event.shiftKey
                  ? selected.includes(object.id)
                    ? selected.filter((id) => id !== object.id)
                    : [...selected, object.id]
                  : selected.includes(object.id)
                    ? selected
                    : [object.id]
                onSelect(ids)
                begin(event, {
                  mode: 'move',
                  start: point(event),
                  current: point(event),
                  points: [],
                  originals: page.objects.filter((item) => ids.includes(item.id)),
                })
              }}
            >
              <ObjectArt object={object} />
              <rect
                x={object.x}
                y={object.y}
                width={Math.max(4, object.width)}
                height={Math.max(4, object.height)}
                fill="transparent"
                stroke="none"
              />
            </g>
          ))}
          {draft && (
            <g pointerEvents="none">
              <ObjectArt object={draft} />
            </g>
          )}
          {tool === 'edit-text' &&
            textRegions.map((region, index) => (
              <rect
                key={`text-${index}`}
                x={region.x}
                y={region.y}
                width={region.width}
                height={region.height}
                fill="#ff6b00"
                fillOpacity={0.06}
                stroke="#ff6b00"
                strokeWidth={0.5}
                onPointerDown={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  const object: PdfEditorObject = {
                    id: crypto.randomUUID(),
                    kind: 'replace-text',
                    ...settings,
                    ...region,
                    background: '#ffffff',
                    text: region.text,
                    fontSize: region.fontSize,
                  }
                  onAdd(object)
                  onSelect([object.id])
                }}
              />
            ))}
          {displayed
            .filter((object) => selected.includes(object.id))
            .map((object) => (
              <g key={`selection-${object.id}`}>
                <rect
                  x={object.x - 2 / scale}
                  y={object.y - 2 / scale}
                  width={object.width + 4 / scale}
                  height={object.height + 4 / scale}
                  fill="none"
                  stroke="#ff6b00"
                  strokeWidth={1 / scale}
                  strokeDasharray={`${4 / scale} ${2 / scale}`}
                  pointerEvents="none"
                />
                <rect
                  x={object.x + object.width - 4 / scale}
                  y={object.y + object.height - 4 / scale}
                  width={8 / scale}
                  height={8 / scale}
                  fill="#fff"
                  stroke="#ff6b00"
                  strokeWidth={1 / scale}
                  style={{ cursor: 'nwse-resize' }}
                  onPointerDown={(event) =>
                    begin(event, {
                      mode: 'resize',
                      start: point(event),
                      current: point(event),
                      points: [],
                      originals: displayed.filter((item) => selected.includes(item.id)),
                    })
                  }
                />
              </g>
            ))}
          {tool === 'forms' &&
            forms.flatMap((field) =>
              field.widgets
                .filter((widget) => widget.pageId === page.id)
                .map((widget, index) => (
                  <foreignObject
                    key={`${field.id}-${index}`}
                    x={widget.x}
                    y={widget.y}
                    width={Math.max(16, widget.width)}
                    height={Math.max(16, widget.height)}
                    onPointerDown={(event) => event.stopPropagation()}
                  >
                    {field.type === 'checkbox' ? (
                      <input
                        type="checkbox"
                        aria-label={field.name}
                        checked={Boolean(formValues[field.name] ?? field.value)}
                        disabled={field.readOnly}
                        onChange={(event) => onFormChange(field.name, event.target.checked)}
                        className={styles.widgetCheck}
                      />
                    ) : field.options?.length ? (
                      <select
                        aria-label={field.name}
                        value={String(formValues[field.name] ?? field.value)}
                        disabled={field.readOnly}
                        onChange={(event) => onFormChange(field.name, event.target.value)}
                        className={styles.widgetInput}
                      >
                        {field.options.map((option) => (
                          <option key={option}>{option}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        aria-label={field.name}
                        value={String(formValues[field.name] ?? field.value)}
                        disabled={field.readOnly}
                        onChange={(event) => onFormChange(field.name, event.target.value)}
                        className={styles.widgetInput}
                      />
                    )}
                  </foreignObject>
                )),
            )}
          {page.crop.top || page.crop.right || page.crop.bottom || page.crop.left ? (
            <path
              d={`M0 0H${page.width}V${page.height}H0Z M${page.crop.left} ${page.crop.top}V${page.height - page.crop.bottom}H${page.width - page.crop.right}V${page.crop.top}Z`}
              fill="#0f172a"
              fillOpacity={0.5}
              fillRule="evenodd"
              pointerEvents="none"
            />
          ) : null}
        </svg>
      </div>
    </div>
  )
}
