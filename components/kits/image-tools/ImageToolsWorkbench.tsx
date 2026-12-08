/* eslint-disable @next/next/no-img-element -- Local image Blob previews never use a remote image optimizer. */
'use client'
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import type { Kit, KitField, KitResult } from '@/lib/kits/types'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { takeKitFiles, validateKitFiles } from '@/lib/kits/file-handoff'
import { imageParityFields } from '@/lib/kits/image-parity-fields'
import { IMAGE_GENERATOR_SLUGS, socialPreset } from '@/lib/kits/image-tools/config'
import { clamp, constrainCrop, cropRegion, type CropRegion } from '@/lib/kits/image-tools/core'
import styles from './image-tools.module.css'

type Gesture = {
  kind: 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'pan'
  x: number
  y: number
  region: CropRegion
  pan: { x: number; y: number }
}
const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
export function ImageToolsWorkbench({
  kit,
  toolbarTarget,
  onStatusChange,
}: {
  kit: Kit
  toolbarTarget?: HTMLElement | null
  onStatusChange?: (status: string) => void
}) {
  const [files, setFiles] = useState<File[]>([]),
    [options, setOptions] = useState<Record<string, string>>(() =>
      Object.fromEntries((imageParityFields(kit) || []).map((field) => [field.key, field.value])),
    )
  const [sourceUrls, setSourceUrls] = useState<string[]>([]),
    [resultUrls, setResultUrls] = useState<string[]>([]),
    [result, setResult] = useState<KitResult | null>(null)
  const [natural, setNatural] = useState({ width: 0, height: 0 }),
    [available, setAvailable] = useState({ width: 800, height: 600 }),
    [index, setIndex] = useState(0)
  const [pending, setPending] = useState(false),
    [exporting, setExporting] = useState(false),
    [error, setError] = useState(''),
    [dragging, setDragging] = useState(false),
    [inspector, setInspector] = useState(false)
  const [zoom, setZoom] = useState(1),
    [pan, setPan] = useState({ x: 0, y: 0 })
  const picker = useRef<HTMLInputElement>(null),
    stage = useRef<HTMLDivElement>(null),
    container = useRef<HTMLDivElement>(null),
    gesture = useRef<Gesture | null>(null)
  const generation = useRef(0),
    mounted = useRef(true)
  const viewer = kit.slug === 'image-viewer',
    compare = kit.slug === 'image-compare',
    crop =
      kit.slug.includes('crop') || (kit.slug === 'image-pixelate' && options.region === 'selection')
  const social = /social-image|instagram-story|x-header|youtube-banner/.test(kit.slug)
  const multi =
    viewer ||
    compare ||
    kit.slug.startsWith('batch-') ||
    ['image-watermark', 'image-convert', 'contact-sheet', 'sprite-sheet-generator'].includes(
      kit.slug,
    )
  const generated = IMAGE_GENERATOR_SLUGS.has(kit.slug) || kit.slug === 'social-image-maker'
  const fields = imageParityFields(kit, options) || []
  const current = Math.min(index, Math.max(0, files.length - 1)),
    source = sourceUrls[current]
  const region = useMemo(() => {
    if (!natural.width) return { x: 0, y: 0, width: 100, height: 100 }
    const r = cropRegion(natural.width, natural.height, options)
    return {
      x: (r.x / natural.width) * 100,
      y: (r.y / natural.height) * 100,
      width: (r.width / natural.width) * 100,
      height: (r.height / natural.height) * 100,
    }
  }, [natural, options])
  const fit = natural.width
    ? Math.max(
        0.01,
        Math.min(
          1,
          (available.width - 40) / natural.width,
          (available.height - 60) / natural.height,
        ),
      )
    : 1
  const imageIndex = useMemo(() => {
    const pack = result?.files || []
    const large = pack.findIndex(
      (file) => /512/.test(file.name) && file.blob.type.startsWith('image/'),
    )
    return large >= 0 ? large : pack.findIndex((file) => file.blob.type.startsWith('image/'))
  }, [result])
  const output = imageIndex >= 0 ? resultUrls[imageIndex] : undefined
  const openFiles = useCallback(
    (next: File[]) => {
      const invalid = validateKitFiles(next)
      if (invalid) {
        setError(invalid)
        return
      }
      if (!multi && next.length > 1) {
        setError('Open one image for this tool, or choose its batch variant.')
        return
      }
      if (compare && next.length !== 2) {
        setError('Choose exactly two images to compare.')
        return
      }
      if (
        next.some(
          (file) =>
            !file.type.startsWith('image/') &&
            !/\.(png|jpe?g|webp|avif|gif|svg|bmp|ico)$/i.test(file.name),
        )
      ) {
        setError('Choose image files.')
        return
      }
      setError('')
      setFiles(next)
      setIndex(0)
      setNatural({ width: 0, height: 0 })
      setZoom(1)
      setPan({ x: 0, y: 0 })
      setResult(null)
      container.current?.focus()
    },
    [multi, compare],
  )
  const openRef = useRef(openFiles)
  openRef.current = openFiles
  useEffect(() => {
    mounted.current = true
    const incoming = takeKitFiles(kit.slug)
    if (incoming.length) openRef.current(incoming)
    return () => {
      mounted.current = false
    }
  }, [kit.slug])
  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL(file))
    setSourceUrls(urls)
    return () => urls.forEach((url) => URL.revokeObjectURL(url))
  }, [files])
  useEffect(() => {
    const urls = (result?.files || []).map((file) => URL.createObjectURL(file.blob))
    setResultUrls(urls)
    return () => urls.forEach((url) => URL.revokeObjectURL(url))
  }, [result])
  useEffect(() => {
    if (!source) return
    let stopped = false
    const image = new Image()
    image.onload = () => {
      if (!stopped) {
        setNatural({ width: image.naturalWidth, height: image.naturalHeight })
        setZoom(1)
        setPan({ x: 0, y: 0 })
      }
    }
    image.onerror = () => {
      if (!stopped) setError('This image format cannot be previewed by your browser.')
    }
    image.src = source
    return () => {
      stopped = true
      image.src = ''
    }
  }, [source])
  useEffect(() => {
    const element = stage.current
    if (!element) return
    const observer = new ResizeObserver(() =>
      setAvailable({ width: element.clientWidth, height: element.clientHeight }),
    )
    observer.observe(element)
    setAvailable({ width: element.clientWidth, height: element.clientHeight })
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    const version = ++generation.current
    if (viewer || (!files.length && !generated && !options.palette?.trim())) {
      setPending(false)
      return
    }
    const controller = new AbortController()
    setPending(true)
    const timer = setTimeout(() => {
      void import('@/lib/kits/engines/image')
        .then((module) =>
          module.runImage(
            kit.slug,
            { text: '', secondary: '', files, options },
            { signal: controller.signal },
          ),
        )
        .then((value) => {
          if (mounted.current && version === generation.current && !controller.signal.aborted) {
            setResult(value)
            setError('')
          }
        })
        .catch((reason) => {
          if (mounted.current && version === generation.current && !controller.signal.aborted) {
            setResult(null)
            setError(reason instanceof Error ? reason.message : 'The image could not be processed.')
          }
        })
        .finally(() => {
          if (mounted.current && version === generation.current) setPending(false)
        })
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [kit.slug, files, options, viewer, generated])
  useEffect(() => {
    onStatusChange?.(
      pending
        ? 'Updating image preview…'
        : error
          ? 'Check your image settings'
          : viewer && files.length
            ? `${current + 1} of ${files.length} · ${natural.width} × ${natural.height} px`
            : result
              ? 'Preview ready · Files stay on this device'
              : 'Open an image to begin',
    )
  }, [pending, error, viewer, files.length, current, natural, result, onStatusChange])
  function updateOption(key: string, value: string) {
    setOptions((previous) => {
      const next = { ...previous, [key]: value }
      if (key === 'platform') {
        const guide = socialPreset(kit.slug, next).guide
        Object.assign(next, {
          guideLeft: String(guide[0]),
          guideTop: String(guide[1]),
          guideRight: String(100 - guide[0] - guide[2]),
          guideBottom: String(100 - guide[1] - guide[3]),
        })
      }
      if (key.startsWith('guide') && key !== 'guides') {
        const opposites: Record<string, string> = {
          guideLeft: 'guideRight',
          guideRight: 'guideLeft',
          guideTop: 'guideBottom',
          guideBottom: 'guideTop',
        }
        next[key] = String(
          clamp(Number(value) || 0, 0, 99 - Number(previous[opposites[key]!] || 0)),
        )
      }
      if (
        natural.width &&
        (key === 'width' || key === 'height') &&
        previous.lockAspect === 'true'
      ) {
        const n = Number(value)
        if (Number.isFinite(n) && n > 0)
          next[key === 'width' ? 'height' : 'width'] = String(
            Math.max(
              1,
              Math.round(
                key === 'width'
                  ? (n * natural.height) / natural.width
                  : (n * natural.width) / natural.height,
              ),
            ),
          )
      }
      if (key === 'aspect' && natural.width) {
        const r = cropRegion(natural.width, natural.height, next)
        const previousRegion = cropRegion(natural.width, natural.height, {
          ...previous,
          aspect: 'free',
        })
        r.x += (previousRegion.width - r.width) / 2
        r.y += (previousRegion.height - r.height) / 2
        Object.assign(next, {
          cropX: String((r.x / natural.width) * 100),
          cropY: String((r.y / natural.height) * 100),
          cropWidth: String((r.width / natural.width) * 100),
          cropHeight: String((r.height / natural.height) * 100),
        })
      }
      return next
    })
  }
  function updateRegion(next: CropRegion) {
    setOptions((previous) => ({
      ...previous,
      cropX: String(next.x),
      cropY: String(next.y),
      cropWidth: String(next.width),
      cropHeight: String(next.height),
    }))
  }
  function begin(event: PointerEvent<HTMLDivElement>, kind: Gesture['kind']) {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    gesture.current = { kind, x: event.clientX, y: event.clientY, region, pan }
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const active = gesture.current
    if (!active) return
    const dx = event.clientX - active.x,
      dy = event.clientY - active.y
    if (active.kind === 'pan') {
      setPan({ x: active.pan.x + dx, y: active.pan.y + dy })
      return
    }
    const ratio =
      options.aspect && options.aspect !== 'free'
        ? ((Number(options.aspect.split(':')[0]) / Number(options.aspect.split(':')[1])) *
            natural.height) /
          natural.width
        : null
    updateRegion(
      constrainCrop(
        active.region,
        ratio,
        active.kind,
        (dx / (natural.width * fit)) * 100,
        (dy / (natural.height * fit)) * 100,
      ),
    )
  }
  function end() {
    gesture.current = null
  }
  async function exportResult() {
    if (pending || exporting) return
    setExporting(true)
    setError('')
    try {
      let blob: Blob, name: string
      if (viewer && files[current]) {
        blob = files[current]!
        name = files[current]!.name
      } else if (result?.files?.length) {
        if (result.files.length > 1) {
          blob = await (await import('@/lib/kits/engines/files')).zipFiles(result.files)
          name = kit.slug + '.zip'
        } else {
          blob = result.files[0]!.blob
          name = result.files[0]!.name
        }
      } else if (result?.text !== undefined) {
        blob = new Blob([result.text], {
          type: kit.slug === 'css-pattern-generator' ? 'text/css' : 'text/plain',
        })
        name = kit.slug + (kit.slug === 'css-pattern-generator' ? '.css' : '.txt')
      } else throw new Error('Wait for a result to export.')
      const url = URL.createObjectURL(blob),
        a = document.createElement('a')
      a.href = url
      a.download = name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      if (mounted.current) setExporting(false)
    }
  }
  function reset() {
    setOptions(
      Object.fromEntries((imageParityFields(kit) || []).map((field) => [field.key, field.value])),
    )
    setError('')
    setPan({ x: 0, y: 0 })
    setZoom(1)
  }
  const toolbar = (
    <div className={styles.headerButtons}>
      <button onClick={() => picker.current?.click()}>
        <FacetedGlyph kind="folder" size={13} /> Open
      </button>
      <button onClick={reset}>Reset</button>
      {!!files.length && (
        <button
          onClick={() => {
            setFiles([])
            setResult(null)
            setIndex(0)
            setNatural({ width: 0, height: 0 })
          }}
        >
          Clear images
        </button>
      )}
      <button
        className={styles.mobileToggle}
        onClick={() => setInspector((value) => !value)}
        aria-expanded={inspector}
      >
        Options
      </button>
      <button
        className={styles.primary}
        onClick={() => void exportResult()}
        disabled={pending || exporting || !(viewer ? files.length : result)}
      >
        <FacetedGlyph kind="download" size={13} />
        {exporting ? 'Exporting…' : 'Export'}
      </button>
    </div>
  )
  const inputPreview =
    (crop || viewer || (compare && options.compareMode !== 'difference')) && source
  const presetGuide = socialPreset(kit.slug, options).guide
  const guide = [
    Number(options.guideLeft ?? presetGuide[0]),
    Number(options.guideTop ?? presetGuide[1]),
    Math.max(
      1,
      100 -
        Number(options.guideLeft ?? presetGuide[0]) -
        Number(options.guideRight ?? 100 - presetGuide[0] - presetGuide[2]),
    ),
    Math.max(
      1,
      100 -
        Number(options.guideTop ?? presetGuide[1]) -
        Number(options.guideBottom ?? 100 - presetGuide[1] - presetGuide[3]),
    ),
  ]
  return (
    <div
      ref={container}
      tabIndex={-1}
      className={styles.workspace}
      aria-label={`${kit.name} image workspace`}
      onDragOver={(event) => {
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false)
      }}
      onDrop={(event) => {
        event.preventDefault()
        setDragging(false)
        if (event.dataTransfer.files.length) openFiles(Array.from(event.dataTransfer.files))
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setInspector(false)
        if (!viewer || isEditable(event.target)) return
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault()
          setIndex(
            (n) =>
              (n + (event.key === 'ArrowRight' ? 1 : -1) + files.length) %
              Math.max(1, files.length),
          )
        }
        if (event.key === '+' || event.key === '=') {
          event.preventDefault()
          setZoom((n) => Math.min(8, n * 1.25))
        }
        if (event.key === '-') {
          event.preventDefault()
          setZoom((n) => Math.max(0.1, n / 1.25))
        }
        if (event.key === '0') {
          setZoom(1)
          setPan({ x: 0, y: 0 })
        }
      }}
    >
      <input
        ref={picker}
        type="file"
        accept="image/*,.avif,.svg,.ico"
        multiple={multi}
        hidden
        onChange={(event) => {
          if (event.target.files?.length) openFiles(Array.from(event.target.files))
          event.target.value = ''
        }}
      />
      {toolbarTarget ? createPortal(toolbar, toolbarTarget) : toolbar}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
          <button aria-label="Dismiss image error" onClick={() => setError('')}>
            ×
          </button>
        </p>
      )}
      <div className={styles.body}>
        <div className={styles.main}>
          <div className={styles.stageHeader}>
            <span>
              {files.length ? files[current]?.name : kit.name}
              {files.length > 1 && !viewer ? ` +${files.length - 1}` : ''}
            </span>
            <span>
              {pending
                ? 'Updating…'
                : viewer
                  ? 'Arrow keys change image · + / − zoom'
                  : crop
                    ? 'Drag selection or its corner handles'
                    : 'Live preview'}
            </span>
          </div>
          <div ref={stage} className={`${styles.stage} ${dragging ? styles.dragging : ''}`}>
            {!files.length && !generated && !options.palette?.trim() ? (
              <div className={styles.empty}>
                <FacetedGlyph kind="image-plus" size={48} />
                <h2>{compare ? 'Compare two images' : 'Open an image to begin'}</h2>
                <p>
                  Drop {multi ? 'images' : 'an image'} here, or choose {multi ? 'files' : 'a file'}{' '}
                  from your device.
                </p>
                <button className={styles.primary} onClick={() => picker.current?.click()}>
                  Choose {compare ? 'two images' : multi ? 'images' : 'image'}
                </button>
              </div>
            ) : inputPreview ? (
              <div
                className={styles.sourceFrame}
                style={{
                  width: Math.max(1, natural.width * fit),
                  height: Math.max(1, natural.height * fit),
                }}
              >
                <img
                  src={source}
                  alt={files[current]?.name || 'Original image'}
                  draggable={false}
                  className={styles.sourceImage}
                  style={
                    viewer
                      ? { transform: `translate(${pan.x}px,${pan.y}px) scale(${zoom})` }
                      : undefined
                  }
                />
                {compare && sourceUrls[1] && (
                  <>
                    <img
                      src={sourceUrls[1]}
                      alt="Second image"
                      draggable={false}
                      className={styles.compareImage}
                      style={{
                        clipPath: `inset(0 ${100 - Number(options.comparePosition || 50)}% 0 0)`,
                      }}
                    />
                    <span
                      className={styles.compareDivider}
                      style={{ left: (options.comparePosition || 50) + '%' }}
                    />
                    <input
                      className={styles.compareRange}
                      type="range"
                      aria-label="Image comparison position"
                      min={0}
                      max={100}
                      step={0.1}
                      value={options.comparePosition || 50}
                      onChange={(event) => updateOption('comparePosition', event.target.value)}
                    />
                  </>
                )}
                {viewer && (
                  <div
                    className={styles.panSurface}
                    onPointerDown={(event) => begin(event, 'pan')}
                    onPointerMove={move}
                    onPointerUp={end}
                    onPointerCancel={end}
                    aria-label="Drag to pan image"
                  />
                )}
                {crop && (
                  <div className={styles.cropMask}>
                    <div
                      className={styles.selection}
                      tabIndex={0}
                      aria-label="Selected image area. Drag to move, or use arrow keys."
                      style={{
                        left: region.x + '%',
                        top: region.y + '%',
                        width: region.width + '%',
                        height: region.height + '%',
                      }}
                      onPointerDown={(event) => begin(event, 'move')}
                      onPointerMove={move}
                      onPointerUp={end}
                      onPointerCancel={end}
                      onKeyDown={(event) => {
                        if (!event.key.startsWith('Arrow')) return
                        event.preventDefault()
                        const step = event.shiftKey ? 0.1 : 1
                        updateRegion(
                          constrainCrop(
                            region,
                            null,
                            'move',
                            event.key === 'ArrowLeft'
                              ? -step
                              : event.key === 'ArrowRight'
                                ? step
                                : 0,
                            event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0,
                          ),
                        )
                      }}
                    >
                      {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                        <div
                          key={corner}
                          role="button"
                          tabIndex={0}
                          aria-label={`Resize selection ${corner}`}
                          className={`${styles.handle} ${styles[corner]}`}
                          onPointerDown={(event) => begin(event, corner)}
                          onPointerMove={move}
                          onPointerUp={end}
                          onPointerCancel={end}
                          onKeyDown={(event) => {
                            if (!event.key.startsWith('Arrow')) return
                            event.preventDefault()
                            event.stopPropagation()
                            const ratio =
                              options.aspect && options.aspect !== 'free'
                                ? ((Number(options.aspect.split(':')[0]) /
                                    Number(options.aspect.split(':')[1])) *
                                    natural.height) /
                                  natural.width
                                : null
                            updateRegion(
                              constrainCrop(
                                region,
                                ratio,
                                corner,
                                event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0,
                                event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0,
                              ),
                            )
                          }}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : output ? (
              <div className={styles.outputFrame}>
                <img src={output} alt={`${kit.name} result`} />
                {social && options.guides === 'true' && (
                  <>
                    <div
                      className={styles.layoutGuide}
                      style={{
                        left: guide[0] + '%',
                        top: guide[1] + '%',
                        width: guide[2] + '%',
                        height: guide[3] + '%',
                      }}
                    >
                      <span>Layout guide</span>
                    </div>
                    {/x-header|profile/.test(kit.slug + ' ' + options.platform) && (
                      <div className={styles.avatarGuide} />
                    )}
                  </>
                )}
              </div>
            ) : result?.html ? (
              <iframe
                title={`${kit.name} preview`}
                sandbox=""
                srcDoc={
                  '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\';img-src data: blob:;font-src data:"><style>body{font-family:system-ui;margin:16px}</style>' +
                  result.html
                }
                className={styles.htmlPreview}
              />
            ) : result?.text ? (
              <pre className={styles.textResult}>{result.text}</pre>
            ) : (
              <p className={styles.empty}>
                {pending ? 'Creating preview…' : 'Adjust the options to create a preview.'}
              </p>
            )}
          </div>
          {viewer && files.length > 0 ? (
            <div className={styles.viewerControls}>
              <button
                aria-label="Previous image"
                disabled={files.length < 2}
                onClick={() => setIndex((n) => (n - 1 + files.length) % files.length)}
              >
                ←
              </button>
              <span>
                {current + 1} / {files.length}
              </span>
              <button
                aria-label="Next image"
                disabled={files.length < 2}
                onClick={() => setIndex((n) => (n + 1) % files.length)}
              >
                →
              </button>
              <button
                onClick={() => {
                  setZoom(1)
                  setPan({ x: 0, y: 0 })
                }}
              >
                Fit
              </button>
              <button aria-label="Zoom out" onClick={() => setZoom((n) => Math.max(0.1, n / 1.25))}>
                −
              </button>
              <span>{Math.round(zoom * 100)}%</span>
              <button aria-label="Zoom in" onClick={() => setZoom((n) => Math.min(8, n * 1.25))}>
                +
              </button>
            </div>
          ) : (
            <div className={styles.previewStatus}>
              <span>
                {natural.width
                  ? `${natural.width} × ${natural.height} source pixels`
                  : 'Generated locally'}
              </span>
              {crop && (
                <span>
                  Selection: {Math.round((natural.width * region.width) / 100)} ×{' '}
                  {Math.round((natural.height * region.height) / 100)}
                </span>
              )}
              {files.length > 0 && result?.files?.[0] && (
                <span>
                  {Math.round(
                    files.reduce((sum, file) => sum + file.size, 0) / 1024,
                  ).toLocaleString()}{' '}
                  KB →{' '}
                  {Math.round(
                    result.files
                      .filter((file) => file.blob.type.startsWith('image/'))
                      .reduce((sum, file) => sum + file.blob.size, 0) / 1024,
                  ).toLocaleString()}{' '}
                  KB
                </span>
              )}
            </div>
          )}
        </div>
        {inspector && (
          <button
            className={styles.inspectorBackdrop}
            aria-label="Close image options"
            onClick={() => setInspector(false)}
          />
        )}
        <aside
          className={`${styles.inspector} ${inspector ? styles.inspectorOpen : ''}`}
          aria-label="Image tool options"
        >
          <button className={styles.mobileToggle} onClick={() => setInspector(false)}>
            Close options
          </button>
          <h2>{viewer ? 'Image information' : 'Options'}</h2>
          {fields.map((field) => (
            <ImageField
              key={field.key}
              field={field}
              value={options[field.key] ?? field.value}
              onChange={(value) => updateOption(field.key, value)}
            />
          ))}
          {viewer && files[current] && (
            <dl>
              <dt>File</dt>
              <dd>{files[current]!.name}</dd>
              <dt>Dimensions</dt>
              <dd>
                {natural.width} × {natural.height}
              </dd>
              <dt>Size</dt>
              <dd>{(files[current]!.size / 1024).toFixed(1)} KB</dd>
            </dl>
          )}
          {social && (
            <p className={styles.note}>
              Guides are adjustable layout references. They are excluded from the exported image;
              platform crops can vary by device.
            </p>
          )}
          {['remove-metadata', 'exif-remover'].includes(kit.slug) && (
            <p className={styles.note}>
              JPEG, PNG, WebP and GIF are stripped without re-encoding pixels. Removing EXIF can
              remove orientation; review the output. Preserved color profiles can contain profile
              descriptions.
            </p>
          )}
          {options.format === 'avif' && (
            <p className={styles.note}>
              AVIF export requires a browser with an AVIF encoder. Decoding AVIF alone does not
              guarantee export support.
            </p>
          )}
          {result?.files && result.files.length > 1 && (
            <section className={styles.files}>
              <h3>Export files</h3>
              {result.files.map((file, index) => (
                <a key={index} href={resultUrls[index]} download={file.name}>
                  {file.name} <span>{Math.round(file.blob.size / 1024)} KB</span>
                </a>
              ))}
            </section>
          )}
          {result?.text && output && (
            <details className={styles.details}>
              <summary>Output details</summary>
              <pre>{result.text}</pre>
            </details>
          )}
        </aside>
      </div>
    </div>
  )
}
function ImageField({
  field,
  value,
  onChange,
}: {
  field: KitField
  value: string
  onChange: (value: string) => void
}) {
  return (
    <label className={`${styles.field} ${field.type === 'checkbox' ? styles.check : ''}`}>
      {field.type !== 'checkbox' && <span>{field.label}</span>}
      {field.type === 'select' ? (
        <select value={value} onChange={(event) => onChange(event.target.value)}>
          {field.choices?.map((choice) => (
            <option key={choice} value={choice}>
              {choice}
            </option>
          ))}
        </select>
      ) : field.type === 'textarea' ? (
        <textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          rows={5}
          spellCheck={false}
        />
      ) : (
        <input
          type={field.type}
          value={value}
          checked={field.type === 'checkbox' ? value === 'true' : undefined}
          min={field.min}
          max={field.max}
          step={field.step}
          onChange={(event) =>
            onChange(field.type === 'checkbox' ? String(event.target.checked) : event.target.value)
          }
        />
      )}
      {field.type === 'checkbox' && <span>{field.label}</span>}
      {field.hint && <small>{field.hint}</small>}
    </label>
  )
}
