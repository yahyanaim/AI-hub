import assert from 'node:assert/strict'
import {
  createImageLayer,
  cropImageScene,
  duplicateImageLayer,
  flipImageScene,
  hitImageLayer,
  imageEditorReducer,
  imageSceneLayout,
  layerFromPoints,
  layerGlobalPoint,
  layerLocalPoint,
  moveImageLayer,
  newImageScene,
  resizeImageScene,
  rotateImageScene,
  validateSceneSize,
  type ImageScene,
  type ImageEditorHistory,
} from '../lib/kits/image-editor'

let checks = 0
function check(label: string, action: () => void) {
  action()
  checks++
  console.log(`ok    ${label}`)
}
const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`)
const shape = createImageLayer('rect', { x: 20, y: 30, width: 80, height: 40, rotation: 27 })
const scene: ImageScene = { ...newImageScene(), width: 400, height: 300, layers: [shape] }

check('rotated canvas coordinates round-trip across every quadrant', () => {
  for (const rotation of [0, 27, 90, 135, 180, 270, 359])
    for (const point of [
      { x: 0, y: 0 },
      { x: 40, y: 20 },
      { x: 80, y: 40 },
    ]) {
      const layer = { ...shape, rotation }
      const result = layerLocalPoint(layer, layerGlobalPoint(layer, point))
      near(result.x, point.x)
      near(result.y, point.y)
    }
})
check('four page rotations restore the scene geometry', () => {
  let rotated = scene
  for (let n = 0; n < 4; n++) rotated = rotateImageScene(rotated)
  assert.equal(rotated.width, scene.width)
  assert.equal(rotated.height, scene.height)
  near(rotated.layers[0]!.x, shape.x)
  near(rotated.layers[0]!.y, shape.y)
  assert.equal(rotated.layers[0]!.rotation, shape.rotation)
})
check('opposite rotations cancel and move the visual center correctly', () => {
  const rotated = rotateImageScene(scene)
  assert.equal(rotated.width, 300)
  assert.equal(rotated.height, 400)
  near(rotated.layers[0]!.x + shape.width / 2, 300 - (shape.y + shape.height / 2))
  near(rotated.layers[0]!.y + shape.height / 2, shape.x + shape.width / 2)
  assert.deepEqual(rotateImageScene(rotated, false), scene)
})
check('each flip is reversible for positioned and rotated layers', () => {
  for (const axis of ['horizontal', 'vertical'] as const)
    assert.deepEqual(flipImageScene(flipImageScene(scene, axis), axis), scene)
})
check(
  'crop translates all layers without flattening text or changing their relative positions',
  () => {
    const text = createImageLayer('text', { x: 100, y: 100 })
    const cropped = cropImageScene(
      { ...scene, layers: [shape, text] },
      { x: 10, y: 20, width: 200, height: 150 },
    )
    assert.equal(cropped.width, 200)
    assert.equal(cropped.height, 150)
    assert.equal(cropped.layers[0]!.x, 10)
    assert.equal(cropped.layers[1]!.y, 80)
    assert.equal(cropped.layers[1]!.kind, 'text')
    assert.equal(scene.layers[0]!.x, 20)
  },
)
check('resizing can scale composition or keep object dimensions', () => {
  const scaled = resizeImageScene(scene, 800, 600, true)
  assert.equal(scaled.layers[0]!.width, 160)
  assert.equal(scaled.layers[0]!.y, 60)
  assert.deepEqual(resizeImageScene(scene, 800, 600, false).layers, scene.layers)
})
check('hit testing selects the uppermost visible unlocked layer after rotation', () => {
  const top = createImageLayer('text', { ...shape, id: crypto.randomUUID() })
  const center = layerGlobalPoint(shape, { x: 40, y: 20 })
  assert.equal(hitImageLayer({ ...scene, layers: [shape, top] }, center)?.id, top.id)
  assert.equal(
    hitImageLayer({ ...scene, layers: [shape, { ...top, locked: true }] }, center)?.id,
    shape.id,
  )
  assert.equal(
    hitImageLayer({ ...scene, layers: [shape, { ...top, visible: false }] }, center)?.id,
    shape.id,
  )
  assert.equal(hitImageLayer(scene, { x: 390, y: 290 }), undefined)
})
check('layer duplication and reordering keep unique identities and independent paths', () => {
  const duplicated = duplicateImageLayer(scene, shape.id)
  const copy = duplicated.scene.layers[1]!
  assert.notEqual(copy.id, shape.id)
  assert.notEqual(copy.points, shape.points)
  assert.equal(copy.x, shape.x + 20)
  assert.equal(moveImageLayer(duplicated.scene, copy.id, -1).layers[0]!.id, copy.id)
})
check('arrows and drawing paths retain reverse directions after normalization', () => {
  const points = [
    { x: 200, y: 100 },
    { x: 10, y: 60 },
    { x: 80, y: 20 },
  ]
  const layer = layerFromPoints('path', points)
  layer.points.forEach((point, n) => {
    near(layer.x + point.x * layer.width, points[n]!.x)
    near(layer.y + point.y * layer.height, points[n]!.y)
  })
})
check('drag previews produce one undo step and redo restores the result', () => {
  let history: ImageEditorHistory = { present: scene, past: [], future: [] }
  const next = cropImageScene(scene, { x: 5, y: 5, width: 200, height: 200 })
  history = imageEditorReducer(history, { type: 'preview', scene: next })
  history = imageEditorReducer(history, { type: 'commit', scene: next, before: scene })
  assert.equal(history.past.length, 1)
  const undone = imageEditorReducer(history, { type: 'undo' })
  assert.deepEqual(undone.present, scene)
  assert.deepEqual(imageEditorReducer(undone, { type: 'redo' }).present, next)
  assert.deepEqual(imageEditorReducer(history, { type: 'reset', scene }).past, [])
})
check('new edits after undo discard stale redo branches', () => {
  const first = { ...scene, width: 450 },
    next = { ...scene, height: 400 }
  let history: ImageEditorHistory = { present: scene, past: [], future: [] }
  history = imageEditorReducer(history, { type: 'commit', scene: first })
  history = imageEditorReducer(history, { type: 'undo' })
  history = imageEditorReducer(history, { type: 'commit', scene: next })
  assert.equal(history.future.length, 0)
  assert.deepEqual(history.present, next)
})
check('screenshot frames include padding and titlebar in export dimensions', () => {
  assert.deepEqual(imageSceneLayout({ ...scene, padding: 20, frame: 'browser' }), {
    width: 440,
    height: 380,
    x: 20,
    y: 60,
    titlebar: 40,
  })
})
check('invalid or memory-heavy canvases are rejected before rendering', () => {
  for (const [w, h, p] of [
    [NaN, 100, 0],
    [0, 100, 0],
    [8193, 10, 0],
    [6000, 6000, 0],
    [100, 100, -1],
  ])
    assert.throws(() => validateSceneSize(w!, h!, p!), /dimensions/)
  assert.throws(() => cropImageScene(scene, { x: NaN, y: 0, width: 10, height: 10 }), /crop/)
  validateSceneSize(1920, 1080, 64)
})
console.log(`\n${checks} image editor scenarios passed`)
