'use client'

import { useEffect, useRef, useState, type PointerEvent } from 'react'
import {
  createImageLayer,
  hitImageLayer,
  imageSceneLayout,
  layerFromPoints,
  layerGlobalPoint,
  layerLocalPoint,
  normalizeImageAngle,
  renderImageScene,
  updateImageLayer,
  type EditorPoint,
  type EditorRect,
  type ImageEditorTool,
  type ImageLayer,
  type ImageScene,
} from '@/lib/kits/image-editor'
import styles from './editor.module.css'

type Corner = 'nw' | 'ne' | 'sw' | 'se'
type Gesture = {
  kind: 'move' | 'resize' | 'rotate' | 'draw' | 'crop'
  start: EditorPoint
  before: ImageScene
  original?: ImageLayer
  id?: string
  corner?: Corner
  points: EditorPoint[]
}
const distance = (a: EditorPoint, b: EditorPoint) => Math.hypot(a.x - b.x, a.y - b.y)
const cornerPoint = (layer: ImageLayer, corner: Corner) =>
  layerGlobalPoint(layer, {
    x: corner.includes('e') ? layer.width : 0,
    y: corner.includes('s') ? layer.height : 0,
  })

export function ImageEditorCanvas({
  scene,
  selectedId,
  tool,
  color,
  strokeWidth,
  assets,
  crop,
  onSelect,
  onPreview,
  onCommit,
  onToolChange,
  onCrop,
}: {
  scene: ImageScene
  selectedId: string | null
  tool: ImageEditorTool
  color: string
  strokeWidth: number
  assets: ReadonlyMap<string, CanvasImageSource>
  crop: EditorRect | null
  onSelect: (id: string | null) => void
  onPreview: (scene: ImageScene) => void
  onCommit: (scene: ImageScene, before: ImageScene) => void
  onToolChange: (tool: ImageEditorTool) => void
  onCrop: (crop: EditorRect | null) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const draft = useRef(scene)
  const [available, setAvailable] = useState({ width: 800, height: 600 })
  const [zoom, setZoom] = useState<number | null>(null)
  const layout = imageSceneLayout(scene)
  const fit = Math.max(
    0.025,
    Math.min(1, (available.width - 48) / layout.width, (available.height - 48) / layout.height),
  )
  const scale = zoom ?? fit
  useEffect(() => {
    if (!gesture.current) draft.current = scene
  }, [scene])
  useEffect(() => {
    const element = viewport.current
    if (!element) return
    const observer = new ResizeObserver(() =>
      setAvailable({ width: element.clientWidth, height: element.clientHeight }),
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const context = canvas.current?.getContext('2d')
      if (!context) return
      renderImageScene(context, scene, assets)
      context.save()
      context.translate(layout.x, layout.y)
      const selected = scene.layers.find((layer) => layer.id === selectedId && layer.visible)
      if (selected && tool === 'select') {
        const corners = (['nw', 'ne', 'se', 'sw'] as Corner[]).map((corner) =>
          cornerPoint(selected, corner),
        )
        context.strokeStyle = '#ff6b00'
        context.lineWidth = 1.5 / scale
        context.beginPath()
        corners.forEach((point, index) =>
          index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y),
        )
        context.closePath()
        context.stroke()
        if (!selected.locked) {
          const top = layerGlobalPoint(selected, { x: selected.width / 2, y: 0 })
          const rotate = layerGlobalPoint(selected, { x: selected.width / 2, y: -28 / scale })
          context.beginPath()
          context.moveTo(top.x, top.y)
          context.lineTo(rotate.x, rotate.y)
          context.stroke()
          for (const point of [...corners, rotate]) {
            context.fillStyle = '#ffffff'
            context.beginPath()
            context.arc(point.x, point.y, 5 / scale, 0, Math.PI * 2)
            context.fill()
            context.stroke()
          }
        }
      }
      if (crop) {
        context.fillStyle = '#0f172a66'
        context.beginPath()
        context.rect(0, 0, scene.width, scene.height)
        context.rect(crop.x, crop.y, crop.width, crop.height)
        context.fill('evenodd')
        context.strokeStyle = '#ff6b00'
        context.lineWidth = 2 / scale
        context.setLineDash([7 / scale, 4 / scale])
        context.strokeRect(crop.x, crop.y, crop.width, crop.height)
      }
      context.restore()
    })
    return () => cancelAnimationFrame(frame)
  }, [scene, assets, selectedId, tool, crop, layout.x, layout.y, scale])

  function position(event: PointerEvent<HTMLCanvasElement>): EditorPoint {
    const box = event.currentTarget.getBoundingClientRect()
    return {
      x: ((event.clientX - box.left) / box.width) * layout.width - layout.x,
      y: ((event.clientY - box.top) / box.height) * layout.height - layout.y,
    }
  }
  const cropPoint = (point: EditorPoint) => ({
    x: Math.max(0, Math.min(scene.width, point.x)),
    y: Math.max(0, Math.min(scene.height, point.y)),
  })
  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0) return
    event.preventDefault()
    event.currentTarget.focus()
    event.currentTarget.setPointerCapture(event.pointerId)
    const point = position(event)
    draft.current = scene
    if (tool === 'crop') {
      const first = cropPoint(point)
      gesture.current = { kind: 'crop', before: scene, start: first, points: [] }
      onCrop({ ...first, width: 0, height: 0 })
      return
    }
    if (tool === 'select') {
      const selected = scene.layers.find(
        (layer) => layer.id === selectedId && layer.visible && !layer.locked,
      )
      if (selected) {
        const corner = (['nw', 'ne', 'sw', 'se'] as Corner[]).find(
          (corner) => distance(point, cornerPoint(selected, corner)) < 10 / scale,
        )
        const rotate = layerGlobalPoint(selected, { x: selected.width / 2, y: -28 / scale })
        if (corner || distance(point, rotate) < 10 / scale) {
          gesture.current = {
            kind: corner ? 'resize' : 'rotate',
            before: scene,
            start: point,
            original: selected,
            id: selected.id,
            corner,
            points: [],
          }
          return
        }
      }
      const hit = hitImageLayer(scene, point, 5 / scale)
      onSelect(hit?.id ?? null)
      if (hit)
        gesture.current = {
          kind: 'move',
          before: scene,
          start: point,
          original: hit,
          id: hit.id,
          points: [],
        }
      return
    }
    if (tool === 'text') {
      const layer = createImageLayer('text', {
        x: point.x,
        y: point.y,
        width: Math.min(400, scene.width),
        height: 110,
        fill: color,
      })
      onSelect(layer.id)
      onCommit({ ...scene, layers: [...scene.layers, layer] }, scene)
      onToolChange('select')
      return
    }
    const kind = tool === 'draw' ? 'path' : tool
    const layer = createImageLayer(kind, {
      ...point,
      width: 1,
      height: 1,
      stroke: color,
      strokeWidth,
    })
    const next = { ...scene, layers: [...scene.layers, layer] }
    draft.current = next
    onPreview(next)
    onSelect(layer.id)
    gesture.current = {
      kind: 'draw',
      before: scene,
      start: point,
      original: layer,
      id: layer.id,
      points: [point],
    }
  }
  function move(event: PointerEvent<HTMLCanvasElement>) {
    const active = gesture.current
    if (!active) return
    const point = position(event)
    if (active.kind === 'crop') {
      const end = cropPoint(point)
      onCrop({
        x: Math.min(end.x, active.start.x),
        y: Math.min(end.y, active.start.y),
        width: Math.abs(end.x - active.start.x),
        height: Math.abs(end.y - active.start.y),
      })
      return
    }
    const original = active.original!
    let layer: ImageLayer
    if (active.kind === 'move') {
      let dx = point.x - active.start.x,
        dy = point.y - active.start.y
      if (event.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) dy = 0
        else dx = 0
      }
      layer = { ...original, x: original.x + dx, y: original.y + dy }
    } else if (active.kind === 'rotate') {
      const cx = original.x + original.width / 2,
        cy = original.y + original.height / 2
      const angle =
        original.rotation +
        ((Math.atan2(point.y - cy, point.x - cx) -
          Math.atan2(active.start.y - cy, active.start.x - cx)) *
          180) /
          Math.PI
      layer = {
        ...original,
        rotation: normalizeImageAngle(event.shiftKey ? Math.round(angle / 15) * 15 : angle),
      }
    } else if (active.kind === 'resize') {
      const local = layerLocalPoint(original, point),
        corner = active.corner!
      let width = Math.max(8, corner.includes('e') ? local.x : original.width - local.x)
      let height = Math.max(8, corner.includes('s') ? local.y : original.height - local.y)
      if (event.shiftKey) height = (width * original.height) / original.width
      width = Math.min(16384, width)
      height = Math.min(16384, height)
      const left = corner.includes('w') ? original.width - width : 0
      const top = corner.includes('n') ? original.height - height : 0
      const center = layerGlobalPoint(original, { x: left + width / 2, y: top + height / 2 })
      layer = { ...original, width, height, x: center.x - width / 2, y: center.y - height / 2 }
    } else if (original.kind === 'path' || original.kind === 'line' || original.kind === 'arrow') {
      if (original.kind === 'path') {
        if (active.points.length < 5000) active.points.push(point)
      } else active.points = [active.start, point]
      layer = layerFromPoints(original.kind, active.points, original)
    } else
      layer = {
        ...original,
        x: Math.min(active.start.x, point.x),
        y: Math.min(active.start.y, point.y),
        width: Math.max(1, Math.abs(point.x - active.start.x)),
        height: Math.max(1, Math.abs(point.y - active.start.y)),
      }
    const next = updateImageLayer(draft.current, original.id, layer)
    draft.current = next
    onPreview(next)
  }
  function end(event: PointerEvent<HTMLCanvasElement>) {
    const active = gesture.current
    if (!active) return
    gesture.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId)
    if (active.kind === 'crop') return
    onCommit(draft.current, active.before)
    if (active.kind === 'draw' && active.original?.kind !== 'path') onToolChange('select')
  }
  return (
    <div className={styles.canvasArea}>
      <div className={styles.canvasViewport} ref={viewport}>
        <div
          className={styles.canvasSheet}
          style={{ width: layout.width * scale, height: layout.height * scale }}
        >
          <canvas
            ref={canvas}
            width={layout.width}
            height={layout.height}
            tabIndex={0}
            aria-label="Image editing canvas. Select a layer, drag to move it, use corner handles to resize and the round handle to rotate."
            className={styles.canvas}
            style={{ cursor: tool === 'select' ? 'default' : 'crosshair' }}
            onPointerDown={start}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={() => {
              if (gesture.current) onPreview(gesture.current.before)
              gesture.current = null
            }}
          />
        </div>
      </div>
      <div className={styles.stageStatus}>
        <span>
          {layout.width} × {layout.height} px
        </span>
        <span className={styles.zoomControls}>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => setZoom(Math.max(0.025, scale / 1.25))}
          >
            −
          </button>
          <button type="button" aria-label="Fit image to workspace" onClick={() => setZoom(null)}>
            {Math.round(scale * 100)}% · Fit
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => setZoom(Math.min(8, scale * 1.25))}
          >
            +
          </button>
        </span>
      </div>
    </div>
  )
}
