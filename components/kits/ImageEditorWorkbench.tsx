'use client'

import { useCallback, useEffect, useReducer, useRef, useState, type ComponentProps } from 'react'
import { createPortal } from 'react-dom'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import type { Kit } from '@/lib/kits/types'
import { takeKitFiles } from '@/lib/kits/file-handoff'
import {
  createImageLayer,
  cropImageScene,
  duplicateImageLayer,
  flipImageScene,
  imageEditorReducer,
  imageSceneLayout,
  moveImageLayer,
  newImageScene,
  renderImageScene,
  resizeImageScene,
  rotateImageScene,
  updateImageLayer,
  validateSceneSize,
  type EditorRect,
  type ImageEditorTool,
  type ImageLayer,
  type ImageScene,
} from '@/lib/kits/image-editor'
import { canvasBlob, loadImage } from '@/lib/kits/engines/image'
import { ImageEditorCanvas } from './image-editor/ImageEditorCanvas'
import { ImageEditorInspector } from './image-editor/ImageEditorInspector'
import styles from './image-editor/editor.module.css'

const tools: {
  id: ImageEditorTool
  label: string
  icon: NonNullable<ComponentProps<typeof FacetedGlyph>['kind']>
}[] = [
  { id: 'select', label: 'Select', icon: 'cursor' },
  { id: 'text', label: 'Text', icon: 'edit' },
  { id: 'rect', label: 'Rectangle', icon: 'grid' },
  { id: 'ellipse', label: 'Ellipse', icon: 'circle' },
  { id: 'line', label: 'Line', icon: 'minus' },
  { id: 'arrow', label: 'Arrow', icon: 'arrow' },
  { id: 'draw', label: 'Draw', icon: 'edit' },
  { id: 'crop', label: 'Crop', icon: 'crop' },
]

export function ImageEditorWorkbench({
  kit,
  toolbarTarget,
  onStatusChange,
}: {
  kit: Kit
  toolbarTarget?: HTMLElement | null
  onStatusChange?: (status: string) => void
}) {
  const screenshot = kit.slug === 'screenshot-studio'
  const [history, dispatch] = useReducer(imageEditorReducer, null, () => ({
    present: newImageScene(screenshot),
    past: [],
    future: [],
  }))
  const scene = history.present
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [tool, setTool] = useState<ImageEditorTool>('select')
  const [color, setColor] = useState('#ff6b00'),
    [strokeWidth, setStrokeWidth] = useState(4)
  const [crop, setCrop] = useState<EditorRect | null>(null)
  const [opened, setOpened] = useState(false),
    [busy, setBusy] = useState(false),
    [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const [format, setFormat] = useState('png'),
    [quality, setQuality] = useState(90)
  const [filename, setFilename] = useState(kit.slug)
  const filePicker = useRef<HTMLInputElement>(null),
    layerPicker = useRef<HTMLInputElement>(null)
  const container = useRef<HTMLDivElement>(null)
  const assets = useRef(new Map<string, CanvasImageSource>())
  const original = useRef<ImageScene>(scene)
  const mounted = useRef(true)
  const openingGeneration = useRef(0)
  const selected = scene.layers.find((layer) => layer.id === selectedId)
  useEffect(() => {
    mounted.current = true
    const assetMap = assets.current
    return () => {
      mounted.current = false
      assetMap.clear()
    }
  }, [])
  useEffect(() => {
    onStatusChange?.(
      opened
        ? `${scene.layers.length} editable ${scene.layers.length === 1 ? 'layer' : 'layers'} · Files stay on this device`
        : 'Open an image to begin',
    )
  }, [opened, scene.layers.length, onStatusChange])
  useEffect(() => {
    if (selectedId && !scene.layers.some((layer) => layer.id === selectedId)) setSelectedId(null)
  }, [scene.layers, selectedId])
  useEffect(() => {
    const retained = new Set(
      [history.present, ...history.past, ...history.future, original.current]
        .flatMap((scene) => scene.layers)
        .flatMap((layer) => (layer.assetId ? [layer.assetId] : [])),
    )
    for (const id of assets.current.keys()) if (!retained.has(id)) assets.current.delete(id)
  }, [history])

  const commit = useCallback((next: ImageScene, before?: ImageScene) => {
    try {
      validateSceneSize(next.width, next.height, next.padding)
      if (next.layers.length > 100) throw new Error('Keep the composition below 100 layers.')
      dispatch({ type: 'commit', scene: next, before })
      setError('')
    } catch (error) {
      setError(error instanceof Error ? error.message : 'The edit could not be applied.')
    }
  }, [])
  const deleteSelected = useCallback(() => {
    if (!selected || selected.locked) return
    commit({ ...scene, layers: scene.layers.filter((layer) => layer.id !== selectedId) })
    setSelectedId(null)
  }, [scene, selected, selectedId, commit])
  const duplicate = useCallback(() => {
    if (!selectedId) return
    const result = duplicateImageLayer(scene, selectedId)
    commit(result.scene)
    if (result.id) setSelectedId(result.id)
  }, [scene, selectedId, commit])

  async function importImages(files: File[], replace: boolean) {
    if (!files.length) return
    const generation = ++openingGeneration.current
    setBusy(true)
    setError('')
    onStatusChange?.('Opening image…')
    try {
      if (files.length > 20) throw new Error('Add up to 20 image layers at a time.')
      if (files.reduce((sum, file) => sum + file.size, 0) > 128 * 1024 * 1024)
        throw new Error('Open up to 128 MB of images at a time.')
      if (!replace && opened && scene.layers.length + files.length > 100)
        throw new Error('Keep the composition below 100 layers.')
      let sourcePixels =
        replace || !opened
          ? 0
          : Array.from(assets.current.values()).reduce(
              (sum, asset) =>
                sum +
                (asset instanceof HTMLImageElement ? asset.naturalWidth * asset.naturalHeight : 0),
              0,
            )
      const images: { assetId: string; name: string; image: HTMLImageElement }[] = []
      for (const file of files) {
        if (file.size > 32 * 1024 * 1024) throw new Error('Use images below 32 MB each.')
        const image = await loadImage(file)
        if (!mounted.current || openingGeneration.current !== generation) return
        sourcePixels += image.naturalWidth * image.naturalHeight
        if (sourcePixels > 64000000)
          throw new Error(
            'The editable images exceed 64 megapixels in memory. Open a new composition or use smaller images.',
          )
        if ((replace || !opened) && !images.length)
          validateSceneSize(image.naturalWidth, image.naturalHeight, screenshot ? 64 : 0)
        images.push({ assetId: crypto.randomUUID(), name: file.name, image })
      }
      let next = scene
      const first = images[0]!
      if (replace || !opened) {
        validateSceneSize(first.image.naturalWidth, first.image.naturalHeight, screenshot ? 64 : 0)
        next = {
          ...newImageScene(screenshot),
          width: first.image.naturalWidth,
          height: first.image.naturalHeight,
          frameTitle: first.name,
        }
        setFilename(first.name.replace(/\.[^.]+$/, ''))
      }
      if (next.layers.length + images.length > 100)
        throw new Error('Keep the composition below 100 layers.')
      if (replace || !opened) assets.current.clear()
      let lastId = ''
      images.forEach(({ assetId, name, image }, index) => {
        assets.current.set(assetId, image)
        const base = (replace || !opened) && index === 0
        const factor = base
          ? 1
          : Math.min(
              1,
              (next.width * 0.75) / image.naturalWidth,
              (next.height * 0.75) / image.naturalHeight,
            )
        const width = image.naturalWidth * factor,
          height = image.naturalHeight * factor
        const layer = createImageLayer('image', {
          assetId,
          name,
          width,
          height,
          x: (next.width - width) / 2,
          y: (next.height - height) / 2,
        })
        lastId = layer.id
        next = { ...next, layers: [...next.layers, layer] }
      })
      if (next.layers.length > 100) throw new Error('Keep the composition below 100 layers.')
      if (replace || !opened) dispatch({ type: 'reset', scene: next })
      else commit(next)
      if (replace || !opened) original.current = next
      setSelectedId(lastId)
      setOpened(true)
      setTool('select')
      setCrop(null)
      onStatusChange?.('Image ready · Drag objects or add an annotation')
    } catch (error) {
      setError(error instanceof Error ? error.message : 'The image could not be opened.')
      onStatusChange?.('Image could not be opened')
    } finally {
      if (mounted.current && generation === openingGeneration.current) setBusy(false)
    }
  }
  const exportImage = useCallback(async () => {
    if (!opened || busy) return
    setBusy(true)
    setError('')
    onStatusChange?.('Exporting image…')
    try {
      validateSceneSize(scene.width, scene.height, scene.padding)
      const layout = imageSceneLayout(scene),
        canvas = document.createElement('canvas')
      canvas.width = layout.width
      canvas.height = layout.height
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Canvas export is unavailable in this browser.')
      renderImageScene(context, scene, assets.current)
      if (format === 'jpeg') {
        context.globalCompositeOperation = 'destination-over'
        context.fillStyle = '#ffffff'
        context.fillRect(0, 0, canvas.width, canvas.height)
      }
      const blob = await canvasBlob(canvas, format, quality / 100)
      if (blob.type !== `image/${format}`)
        throw new Error(`This browser cannot export ${format.toUpperCase()}. Choose PNG or JPEG.`)
      const url = URL.createObjectURL(blob),
        anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `${filename.replace(/[\\/:*?"<>|]/g, '-') || kit.slug}.${format === 'jpeg' ? 'jpg' : format}`
      anchor.click()
      setTimeout(() => URL.revokeObjectURL(url), 1500)
      onStatusChange?.(
        `Exported ${layout.width} × ${layout.height} ${format.toUpperCase()} · ${Math.max(1, Math.round(blob.size / 1024))} KB`,
      )
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Image export failed.')
      onStatusChange?.('Export failed')
    } finally {
      if (mounted.current) setBusy(false)
    }
  }, [scene, format, quality, filename, opened, busy, kit.slug, onStatusChange])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!opened || !container.current?.contains(document.activeElement)) return
      const target = event.target as HTMLElement | null
      if (target?.matches('input,textarea,select') || target?.isContentEditable) return
      const modifier = event.metaKey || event.ctrlKey
      if (modifier && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        dispatch({ type: event.shiftKey ? 'redo' : 'undo' })
        setCrop(null)
        return
      }
      if (modifier && event.key.toLowerCase() === 'y') {
        event.preventDefault()
        dispatch({ type: 'redo' })
        return
      }
      if (modifier && event.key.toLowerCase() === 'd') {
        event.preventDefault()
        duplicate()
        return
      }
      if (modifier && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void exportImage()
        return
      }
      if (event.key === 'Escape') {
        setTool('select')
        setCrop(null)
        return
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault()
        deleteSelected()
        return
      }
      if (
        selected &&
        !selected.locked &&
        ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)
      ) {
        event.preventDefault()
        const delta = event.shiftKey ? 10 : 1
        commit(
          updateImageLayer(scene, selected.id, {
            x:
              selected.x +
              (event.key === 'ArrowLeft' ? -delta : event.key === 'ArrowRight' ? delta : 0),
            y:
              selected.y +
              (event.key === 'ArrowUp' ? -delta : event.key === 'ArrowDown' ? delta : 0),
          }),
        )
        return
      }
      if (!modifier) {
        const shortcuts: Record<string, ImageEditorTool> = {
          v: 'select',
          t: 'text',
          r: 'rect',
          e: 'ellipse',
          l: 'line',
          a: 'arrow',
          b: 'draw',
          c: 'crop',
        }
        const next = shortcuts[event.key.toLowerCase()]
        if (next) {
          event.preventDefault()
          setTool(next)
          setCrop(null)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [scene, opened, selected, commit, deleteSelected, duplicate, exportImage])

  const importCurrent = useRef(importImages)
  importCurrent.current = importImages
  useEffect(() => {
    const files = takeKitFiles(kit.slug)
    if (files.length) void importCurrent.current(files, true)
  }, [kit.slug])

  const header = (
    <div className={styles.headerButtons}>
      <button
        type="button"
        disabled={busy}
        onClick={() => filePicker.current?.click()}
        aria-label="Open image"
      >
        <FacetedGlyph kind="folder" size={13} />
        Open
      </button>
      <button
        type="button"
        disabled={!opened || busy}
        className={styles.exportButton}
        onClick={() => void exportImage()}
        aria-label="Export image"
      >
        <FacetedGlyph kind="download" size={13} />
        {busy ? 'Working…' : 'Export'}
      </button>
    </div>
  )
  return (
    <div
      ref={container}
      className={`${styles.workbench} ${dragging ? styles.dropActive : ''}`}
      aria-label={`${kit.name} layered image editor`}
      onDragOver={(event) => {
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={(event) => {
        event.preventDefault()
        setDragging(false)
        if (!busy) void importImages(Array.from(event.dataTransfer.files), !opened)
      }}
    >
      <input
        ref={filePicker}
        type="file"
        accept="image/*"
        className="sr-only"
        aria-label="Choose image to edit"
        onChange={(event) => {
          if (event.target.files?.length) void importImages(Array.from(event.target.files), true)
          event.target.value = ''
        }}
      />
      <input
        ref={layerPicker}
        type="file"
        multiple
        accept="image/*"
        className="sr-only"
        aria-label="Choose image layers"
        onChange={(event) => {
          if (event.target.files?.length) void importImages(Array.from(event.target.files), false)
          event.target.value = ''
        }}
      />
      {toolbarTarget ? (
        createPortal(header, toolbarTarget)
      ) : (
        <div className={styles.toolbar}>{header}</div>
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {opened ? (
        <>
          <div className={styles.toolbar} role="toolbar" aria-label="Image editing tools">
            {tools.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={tool === item.id}
                disabled={busy}
                onClick={() => {
                  setTool(item.id)
                  setCrop(
                    item.id === 'crop'
                      ? { x: 0, y: 0, width: scene.width, height: scene.height }
                      : null,
                  )
                }}
              >
                <FacetedGlyph kind={item.icon} size={12} />
                {item.label}
              </button>
            ))}
            <span className={styles.separator} />
            <button type="button" disabled={busy} onClick={() => layerPicker.current?.click()}>
              <FacetedGlyph kind="image-plus" size={13} />
              Add image
            </button>
            <button
              type="button"
              aria-label="Undo image edit"
              disabled={!history.past.length || busy}
              onClick={() => {
                dispatch({ type: 'undo' })
                setCrop(null)
              }}
            >
              Undo
            </button>
            <button
              type="button"
              aria-label="Redo image edit"
              disabled={!history.future.length || busy}
              onClick={() => {
                dispatch({ type: 'redo' })
                setCrop(null)
              }}
            >
              Redo
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                commit(original.current)
                setCrop(null)
                setTool('select')
              }}
            >
              Reset edits
            </button>
            <label className={styles.paintColor}>
              Drawing color
              <input
                type="color"
                value={color}
                onChange={(event) => setColor(event.target.value)}
              />
            </label>
            <label className={styles.paintColor}>
              Stroke
              <input
                className={styles.brushSize}
                type="number"
                aria-label="Drawing stroke width"
                min={1}
                max={100}
                value={strokeWidth}
                onChange={(event) =>
                  setStrokeWidth(Math.max(1, Math.min(100, Number(event.target.value) || 1)))
                }
              />
            </label>
          </div>
          <div className={styles.exportSettings}>
            <label>
              Export format{' '}
              <select
                aria-label="Image export format"
                value={format}
                onChange={(event) => setFormat(event.target.value)}
              >
                <option value="png">PNG</option>
                <option value="jpeg">JPEG</option>
                <option value="webp">WebP</option>
              </select>
            </label>
            {format !== 'png' && (
              <label>
                Quality {quality}%{' '}
                <input
                  type="range"
                  aria-label="Image export quality"
                  min={10}
                  max={100}
                  value={quality}
                  onChange={(event) => setQuality(Number(event.target.value))}
                />
              </label>
            )}
            <span className="ml-auto">
              {tool === 'text'
                ? 'Click the canvas to add text'
                : tool === 'select'
                  ? 'Select · drag · resize · rotate'
                  : tool === 'crop'
                    ? 'Drag to select a crop'
                    : 'Drag on the canvas to draw'}
            </span>
          </div>
          {crop && (
            <div className={styles.cropBar} aria-label="Crop selection">
              {(['x', 'y', 'width', 'height'] as const).map((key) => (
                <label key={key}>
                  {key[0]!.toUpperCase() + key.slice(1)}{' '}
                  <input
                    type="number"
                    aria-label={`Crop ${key}`}
                    value={Math.round(crop[key])}
                    min={key === 'width' || key === 'height' ? 1 : 0}
                    max={key === 'x' || key === 'width' ? scene.width : scene.height}
                    onChange={(event) =>
                      setCrop({ ...crop, [key]: Math.max(0, Number(event.target.value) || 0) })
                    }
                  />
                </label>
              ))}
              <button
                type="button"
                className={styles.applyCrop}
                disabled={crop.width < 1 || crop.height < 1}
                onClick={() => {
                  commit(cropImageScene(scene, crop))
                  setCrop(null)
                  setTool('select')
                }}
              >
                Apply crop
              </button>
              <button
                type="button"
                onClick={() => {
                  setCrop(null)
                  setTool('select')
                }}
              >
                Cancel crop
              </button>
            </div>
          )}
          <div className={styles.body}>
            <div className={styles.stage}>
              <ImageEditorCanvas
                scene={scene}
                selectedId={selectedId}
                tool={tool}
                color={color}
                strokeWidth={strokeWidth}
                assets={assets.current}
                crop={crop}
                onSelect={setSelectedId}
                onPreview={(next) => dispatch({ type: 'preview', scene: next })}
                onCommit={commit}
                onToolChange={setTool}
                onCrop={setCrop}
              />
            </div>
            <ImageEditorInspector
              scene={scene}
              selectedId={selectedId}
              screenshot={screenshot}
              onSceneChange={(patch) => commit({ ...scene, ...patch })}
              onResize={(width, height, scale) => {
                try {
                  commit(resizeImageScene(scene, width, height, scale))
                } catch (error) {
                  setError((error as Error).message)
                }
              }}
              onLayerChange={(id, patch) => commit(updateImageLayer(scene, id, patch))}
              onSelect={(id) => {
                setSelectedId(id)
                setTool('select')
                setCrop(null)
              }}
              onDuplicate={duplicate}
              onDelete={deleteSelected}
              onOrder={(delta) => {
                if (selectedId) commit(moveImageLayer(scene, selectedId, delta))
              }}
              onRotateScene={(clockwise) => commit(rotateImageScene(scene, clockwise))}
              onFlipScene={(axis) => commit(flipImageScene(scene, axis))}
            />
          </div>
          <p className={styles.keyboardHint}>
            Shift-drag: keep image proportions or snap rotation · Arrow keys: nudge · Delete: remove
            · ⌘/Ctrl Z: undo · ⌘/Ctrl D: duplicate · ⌘/Ctrl S: export
          </p>
        </>
      ) : (
        <div className={styles.empty}>
          <FacetedGlyph kind="image-plus" size={44} />
          <h2>
            {screenshot ? 'Create a screenshot composition' : 'Edit your image, layer by layer'}
          </h2>
          <p>
            {screenshot
              ? 'Open a screenshot, add a background and window frame, then annotate it with editable text, shapes and arrows.'
              : 'Open a photo to crop, adjust colors, add text, shapes and image layers. Every object stays editable until you export.'}
          </p>
          <div className={styles.emptyActions}>
            <button
              type="button"
              disabled={busy}
              className="liquid-glass-btn-accent rounded-xl px-5 py-2.5 text-sm font-semibold"
              onClick={() => filePicker.current?.click()}
            >
              Choose image
            </button>
            <button
              type="button"
              disabled={busy}
              className="liquid-glass-btn rounded-xl px-5 py-2.5 text-sm"
              onClick={() => {
                const blank = newImageScene(screenshot)
                dispatch({ type: 'reset', scene: blank })
                original.current = blank
                setOpened(true)
                setSelectedId(null)
              }}
            >
              Create blank canvas
            </button>
          </div>
          <p>Drop images here · No upload · PNG, JPEG, WebP and browser-supported image files</p>
        </div>
      )}
    </div>
  )
}
