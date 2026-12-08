export type EditorPoint = { x: number; y: number }
export type EditorRect = EditorPoint & { width: number; height: number }
export type ImageEditorTool =
  | 'select'
  | 'text'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'draw'
  | 'crop'
export type ImageLayerKind = 'image' | 'text' | 'rect' | 'ellipse' | 'line' | 'arrow' | 'path'
export type ImageLayer = EditorRect & {
  id: string
  kind: ImageLayerKind
  name: string
  rotation: number
  opacity: number
  visible: boolean
  locked: boolean
  flipX: boolean
  flipY: boolean
  fill: string
  stroke: string
  strokeWidth: number
  text: string
  fontFamily: string
  fontSize: number
  fontWeight: number
  textAlign: 'left' | 'center' | 'right'
  points: EditorPoint[]
  assetId?: string
  brightness: number
  contrast: number
  saturation: number
  blur: number
  filter: string
}
export type ImageScene = {
  width: number
  height: number
  layers: ImageLayer[]
  background: 'transparent' | 'solid' | 'gradient'
  color: string
  secondColor: string
  gradientAngle: number
  padding: number
  radius: number
  shadow: number
  frame: 'none' | 'browser' | 'macos'
  frameTitle: string
}
export type ImageEditorHistory = { past: ImageScene[]; present: ImageScene; future: ImageScene[] }
export type ImageEditorAction =
  | { type: 'reset'; scene: ImageScene }
  | { type: 'preview'; scene: ImageScene }
  | { type: 'commit'; scene: ImageScene; before?: ImageScene }
  | { type: 'undo' | 'redo' }

export const IMAGE_EDITOR_FILTERS = [
  'none',
  'noir',
  'warm',
  'cool',
  'matte',
  'vintage',
  'grayscale',
  'sepia',
  'invert',
] as const
export function newImageScene(screenshot = false): ImageScene {
  return {
    width: 1280,
    height: 800,
    layers: [],
    background: screenshot ? 'gradient' : 'transparent',
    color: '#c7d2fe',
    secondColor: '#fbcfe8',
    gradientAngle: 135,
    padding: screenshot ? 64 : 0,
    radius: screenshot ? 16 : 0,
    shadow: screenshot ? 28 : 0,
    frame: screenshot ? 'browser' : 'none',
    frameTitle: 'Screenshot',
  }
}
export function createImageLayer(
  kind: ImageLayerKind,
  patch: Partial<ImageLayer> = {},
): ImageLayer {
  return {
    id: crypto.randomUUID(),
    kind,
    name: kind === 'path' ? 'Drawing' : kind[0]!.toUpperCase() + kind.slice(1),
    x: 40,
    y: 40,
    width: 240,
    height: kind === 'text' ? 90 : 150,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    flipX: false,
    flipY: false,
    fill: kind === 'text' ? '#111827' : 'transparent',
    stroke: '#ff6b00',
    strokeWidth: kind === 'text' ? 0 : 4,
    text: 'Your text',
    fontFamily: 'Arial',
    fontSize: 40,
    fontWeight: 700,
    textAlign: 'left',
    points: [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ],
    brightness: 100,
    contrast: 100,
    saturation: 100,
    blur: 0,
    filter: 'none',
    ...patch,
  }
}
export function imageSceneLayout(scene: ImageScene) {
  const titlebar = scene.frame === 'none' ? 0 : 40
  return {
    width: scene.width + scene.padding * 2,
    height: scene.height + scene.padding * 2 + titlebar,
    x: scene.padding,
    y: scene.padding + titlebar,
    titlebar,
  }
}
export function validateSceneSize(width: number, height: number, padding = 0) {
  if (
    ![width, height, padding].every(Number.isFinite) ||
    width < 1 ||
    height < 1 ||
    padding < 0 ||
    width > 8192 ||
    height > 8192 ||
    (width + padding * 2) * (height + padding * 2 + 40) > 24_000_000
  )
    throw new Error(
      'Use positive dimensions up to 8192 pixels and a total canvas below 24 megapixels.',
    )
}
export function updateImageLayer(
  scene: ImageScene,
  id: string,
  patch: Partial<ImageLayer>,
): ImageScene {
  return {
    ...scene,
    layers: scene.layers.map((layer) =>
      layer.id === id ? { ...layer, ...patch, id: layer.id, kind: layer.kind } : layer,
    ),
  }
}
export function moveImageLayer(scene: ImageScene, id: string, direction: number): ImageScene {
  const index = scene.layers.findIndex((layer) => layer.id === id)
  const target = Math.max(0, Math.min(scene.layers.length - 1, index + direction))
  if (index < 0 || target === index) return scene
  const layers = [...scene.layers]
  const [layer] = layers.splice(index, 1)
  layers.splice(target, 0, layer!)
  return { ...scene, layers }
}
export function duplicateImageLayer(
  scene: ImageScene,
  id: string,
): { scene: ImageScene; id?: string } {
  const index = scene.layers.findIndex((layer) => layer.id === id)
  if (index < 0) return { scene }
  const layer = scene.layers[index]!
  const copy = {
    ...layer,
    id: crypto.randomUUID(),
    name: layer.name + ' copy',
    x: layer.x + 20,
    y: layer.y + 20,
    points: layer.points.map((p) => ({ ...p })),
  }
  const layers = [...scene.layers]
  layers.splice(index + 1, 0, copy)
  return { scene: { ...scene, layers }, id: copy.id }
}
export function imageEditorReducer(
  history: ImageEditorHistory,
  action: ImageEditorAction,
): ImageEditorHistory {
  if (action.type === 'reset') return { present: action.scene, past: [], future: [] }
  if (action.type === 'preview') return { ...history, present: action.scene }
  if (action.type === 'commit') {
    const before = action.before ?? history.present
    if (JSON.stringify(before) === JSON.stringify(action.scene))
      return { ...history, present: action.scene }
    return { past: [...history.past, before].slice(-40), present: action.scene, future: [] }
  }
  if (action.type === 'undo') {
    if (!history.past.length) return history
    return {
      past: history.past.slice(0, -1),
      present: history.past[history.past.length - 1]!,
      future: [history.present, ...history.future],
    }
  }
  if (!history.future.length) return history
  return {
    past: [...history.past, history.present].slice(-40),
    present: history.future[0]!,
    future: history.future.slice(1),
  }
}
export function cropImageScene(scene: ImageScene, rect: EditorRect): ImageScene {
  const x = Math.max(0, Math.min(scene.width - 1, Math.round(rect.x)))
  const y = Math.max(0, Math.min(scene.height - 1, Math.round(rect.y)))
  const width = Math.min(scene.width - x, Math.max(1, Math.round(rect.width)))
  const height = Math.min(scene.height - y, Math.max(1, Math.round(rect.height)))
  if (![x, y, width, height].every(Number.isFinite))
    throw new Error('Choose a valid crop rectangle.')
  return {
    ...scene,
    width,
    height,
    layers: scene.layers.map((layer) => ({ ...layer, x: layer.x - x, y: layer.y - y })),
  }
}
export function resizeImageScene(
  scene: ImageScene,
  width: number,
  height: number,
  scaleLayers: boolean,
): ImageScene {
  width = Math.round(width)
  height = Math.round(height)
  validateSceneSize(width, height, scene.padding)
  const sx = width / scene.width,
    sy = height / scene.height
  return {
    ...scene,
    width,
    height,
    layers: scaleLayers
      ? scene.layers.map((layer) => ({
          ...layer,
          x: layer.x * sx,
          y: layer.y * sy,
          width: layer.width * sx,
          height: layer.height * sy,
          fontSize: layer.fontSize * Math.min(sx, sy),
          strokeWidth: layer.strokeWidth * Math.min(sx, sy),
        }))
      : scene.layers,
  }
}
export function rotateImageScene(scene: ImageScene, clockwise = true): ImageScene {
  return {
    ...scene,
    width: scene.height,
    height: scene.width,
    layers: scene.layers.map((layer) => {
      const cx = layer.x + layer.width / 2,
        cy = layer.y + layer.height / 2
      const x = clockwise ? scene.height - cy : cy,
        y = clockwise ? cx : scene.width - cx
      return {
        ...layer,
        x: x - layer.width / 2,
        y: y - layer.height / 2,
        rotation: normalizeImageAngle(layer.rotation + (clockwise ? 90 : -90)),
      }
    }),
  }
}
export function flipImageScene(scene: ImageScene, axis: 'horizontal' | 'vertical'): ImageScene {
  return {
    ...scene,
    layers: scene.layers.map((layer) => ({
      ...layer,
      x: axis === 'horizontal' ? scene.width - layer.x - layer.width : layer.x,
      y: axis === 'vertical' ? scene.height - layer.y - layer.height : layer.y,
      rotation: normalizeImageAngle(-layer.rotation),
      flipX: axis === 'horizontal' ? !layer.flipX : layer.flipX,
      flipY: axis === 'vertical' ? !layer.flipY : layer.flipY,
    })),
  }
}
export const normalizeImageAngle = (angle: number) => ((angle % 360) + 360) % 360
export function layerLocalPoint(layer: ImageLayer, point: EditorPoint): EditorPoint {
  const angle = (-layer.rotation * Math.PI) / 180
  const x = point.x - layer.x - layer.width / 2,
    y = point.y - layer.y - layer.height / 2
  return {
    x: x * Math.cos(angle) - y * Math.sin(angle) + layer.width / 2,
    y: x * Math.sin(angle) + y * Math.cos(angle) + layer.height / 2,
  }
}
export function layerGlobalPoint(layer: ImageLayer, point: EditorPoint): EditorPoint {
  const angle = (layer.rotation * Math.PI) / 180
  const x = point.x - layer.width / 2,
    y = point.y - layer.height / 2
  return {
    x: layer.x + layer.width / 2 + x * Math.cos(angle) - y * Math.sin(angle),
    y: layer.y + layer.height / 2 + x * Math.sin(angle) + y * Math.cos(angle),
  }
}
export function hitImageLayer(
  scene: ImageScene,
  point: EditorPoint,
  tolerance = 4,
): ImageLayer | undefined {
  return [...scene.layers].reverse().find((layer) => {
    if (!layer.visible || layer.locked) return false
    const p = layerLocalPoint(layer, point)
    return (
      p.x >= -tolerance &&
      p.y >= -tolerance &&
      p.x <= layer.width + tolerance &&
      p.y <= layer.height + tolerance
    )
  })
}
export function layerFromPoints(
  kind: 'line' | 'arrow' | 'path',
  points: EditorPoint[],
  patch: Partial<ImageLayer> = {},
): ImageLayer {
  const x = Math.min(...points.map((p) => p.x)),
    y = Math.min(...points.map((p) => p.y))
  const width = Math.max(1, Math.max(...points.map((p) => p.x)) - x),
    height = Math.max(1, Math.max(...points.map((p) => p.y)) - y)
  return createImageLayer(kind, {
    ...patch,
    x,
    y,
    width,
    height,
    points: points.map((p) => ({ x: (p.x - x) / width, y: (p.y - y) / height })),
  })
}

const presetFilters: Record<string, string> = {
  none: '',
  noir: 'grayscale(1) contrast(1.25)',
  warm: 'sepia(.28) saturate(1.2)',
  cool: 'hue-rotate(15deg) saturate(.85)',
  matte: 'contrast(.85) brightness(1.08) saturate(.8)',
  vintage: 'sepia(.5) contrast(.9)',
  grayscale: 'grayscale(1)',
  sepia: 'sepia(1)',
  invert: 'invert(1)',
}
function roundedPath(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
) {
  context.beginPath()
  context.roundRect(x, y, w, h, Math.min(radius, w / 2, h / 2))
}
function drawTextLayer(context: CanvasRenderingContext2D, layer: ImageLayer) {
  context.font = `${layer.fontWeight} ${layer.fontSize}px ${layer.fontFamily}`
  context.textBaseline = 'top'
  context.textAlign = layer.textAlign
  const left =
    layer.textAlign === 'center' ? layer.width / 2 : layer.textAlign === 'right' ? layer.width : 0
  const lines: string[] = []
  for (const paragraph of layer.text.split('\n')) {
    let line = ''
    for (const word of paragraph.split(' ')) {
      const next = line ? line + ' ' + word : word
      if (line && context.measureText(next).width > layer.width) {
        lines.push(line)
        line = word
      } else line = next
    }
    lines.push(line)
  }
  context.save()
  context.beginPath()
  context.rect(0, 0, layer.width, layer.height)
  context.clip()
  lines.forEach((line, index) => {
    const y = index * layer.fontSize * 1.25
    if (layer.strokeWidth > 0) context.strokeText(line, left, y)
    if (layer.fill !== 'transparent') context.fillText(line, left, y)
  })
  context.restore()
}
export function drawImageEditorLayer(
  context: CanvasRenderingContext2D,
  layer: ImageLayer,
  assets: ReadonlyMap<string, CanvasImageSource>,
) {
  if (!layer.visible || layer.opacity <= 0) return
  context.save()
  context.translate(layer.x + layer.width / 2, layer.y + layer.height / 2)
  context.rotate((layer.rotation * Math.PI) / 180)
  context.scale(layer.flipX ? -1 : 1, layer.flipY ? -1 : 1)
  context.translate(-layer.width / 2, -layer.height / 2)
  context.globalAlpha = layer.opacity
  context.fillStyle = layer.fill
  context.strokeStyle = layer.stroke
  context.lineWidth = layer.strokeWidth
  context.lineJoin = 'round'
  context.lineCap = 'round'
  if (layer.kind === 'image') {
    const image = layer.assetId ? assets.get(layer.assetId) : undefined
    if (image) {
      context.filter =
        `brightness(${layer.brightness}%) contrast(${layer.contrast}%) saturate(${layer.saturation}%) blur(${layer.blur}px) ${presetFilters[layer.filter] || ''}`.trim()
      context.drawImage(image, 0, 0, layer.width, layer.height)
    }
  } else if (layer.kind === 'text') drawTextLayer(context, layer)
  else if (layer.kind === 'rect' || layer.kind === 'ellipse') {
    context.beginPath()
    if (layer.kind === 'rect') context.rect(0, 0, layer.width, layer.height)
    else
      context.ellipse(
        layer.width / 2,
        layer.height / 2,
        layer.width / 2,
        layer.height / 2,
        0,
        0,
        Math.PI * 2,
      )
    if (layer.fill !== 'transparent') context.fill()
    if (layer.strokeWidth > 0) context.stroke()
  } else {
    context.beginPath()
    layer.points.forEach((p, index) =>
      index
        ? context.lineTo(p.x * layer.width, p.y * layer.height)
        : context.moveTo(p.x * layer.width, p.y * layer.height),
    )
    context.stroke()
    if (layer.kind === 'arrow' && layer.points.length >= 2) {
      const a = layer.points[layer.points.length - 2]!,
        b = layer.points[layer.points.length - 1]!
      const x = b.x * layer.width,
        y = b.y * layer.height
      const angle = Math.atan2((b.y - a.y) * layer.height, (b.x - a.x) * layer.width),
        size = Math.max(12, layer.strokeWidth * 3)
      context.beginPath()
      context.moveTo(x, y)
      context.lineTo(
        x - size * Math.cos(angle - Math.PI / 6),
        y - size * Math.sin(angle - Math.PI / 6),
      )
      context.moveTo(x, y)
      context.lineTo(
        x - size * Math.cos(angle + Math.PI / 6),
        y - size * Math.sin(angle + Math.PI / 6),
      )
      context.stroke()
    }
  }
  context.restore()
}
export function renderImageScene(
  context: CanvasRenderingContext2D,
  scene: ImageScene,
  assets: ReadonlyMap<string, CanvasImageSource>,
) {
  const layout = imageSceneLayout(scene)
  context.save()
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, layout.width, layout.height)
  if (scene.background !== 'transparent') {
    if (scene.background === 'gradient') {
      const a = (scene.gradientAngle * Math.PI) / 180,
        cx = layout.width / 2,
        cy = layout.height / 2,
        length = Math.abs(layout.width * Math.cos(a)) + Math.abs(layout.height * Math.sin(a))
      const gradient = context.createLinearGradient(
        cx - (Math.cos(a) * length) / 2,
        cy - (Math.sin(a) * length) / 2,
        cx + (Math.cos(a) * length) / 2,
        cy + (Math.sin(a) * length) / 2,
      )
      gradient.addColorStop(0, scene.color)
      gradient.addColorStop(1, scene.secondColor)
      context.fillStyle = gradient
    } else context.fillStyle = scene.color
    context.fillRect(0, 0, layout.width, layout.height)
  }
  if (scene.shadow > 0 || scene.frame !== 'none') {
    context.save()
    context.fillStyle = '#ffffff'
    context.shadowColor = '#0f172a55'
    context.shadowBlur = scene.shadow
    context.shadowOffsetY = scene.shadow / 3
    roundedPath(
      context,
      layout.x,
      scene.padding,
      scene.width,
      scene.height + layout.titlebar,
      scene.radius,
    )
    context.fill()
    context.restore()
  }
  context.save()
  roundedPath(
    context,
    layout.x,
    scene.padding,
    scene.width,
    scene.height + layout.titlebar,
    scene.radius,
  )
  context.clip()
  if (scene.frame !== 'none') {
    context.fillStyle = '#f8fafc'
    context.fillRect(layout.x, scene.padding, scene.width, layout.titlebar)
    context.fillStyle = '#64748b'
    context.font = '12px Arial'
    context.textBaseline = 'middle'
    const dots = ['#fb7185', '#fbbf24', '#34d399']
    dots.forEach((color, index) => {
      context.fillStyle = color
      context.beginPath()
      context.arc(layout.x + 17 + index * 17, scene.padding + 20, 5, 0, Math.PI * 2)
      context.fill()
    })
    context.fillStyle = '#64748b'
    context.textAlign = 'center'
    context.fillText(
      scene.frameTitle,
      layout.x + scene.width / 2,
      scene.padding + 20,
      Math.max(20, scene.width - 160),
    )
    if (scene.frame === 'browser') {
      context.strokeStyle = '#cbd5e1'
      context.lineWidth = 1
      context.strokeRect(layout.x + 87, scene.padding + 8, Math.max(20, scene.width - 108), 24)
    }
  }
  context.translate(layout.x, layout.y)
  context.beginPath()
  context.rect(0, 0, scene.width, scene.height)
  context.clip()
  for (const layer of scene.layers) drawImageEditorLayer(context, layer, assets)
  context.restore()
  context.restore()
}
