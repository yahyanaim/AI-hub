// Component state/handler integration with native Canvas processors. CSS, DOM refs
// and image elements are test adapters; this does not certify browser rendering.
const assert = require('node:assert/strict'),
  path = require('node:path'),
  React = require('react')
const { act, create } = require('react-test-renderer')
require.extensions['.css'] = (module) => {
  module.exports = { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) }
}
let native
try {
  native = require('@napi-rs/canvas')
} catch {
  native = require(
    path.join(process.cwd(), '../kits-reference/native-canvas/node_modules/@napi-rs/canvas'),
  )
}
const blobs = new Map(),
  descriptor = Object.getOwnPropertyDescriptor(native.Image.prototype, 'src')
class TestImage extends native.Image {
  set src(value) {
    if (!value) return
    if (blobs.has(value))
      void blobs
        .get(value)
        .arrayBuffer()
        .then((data) => descriptor.set.call(this, Buffer.from(data)))
    else descriptor.set.call(this, value)
  }
  get src() {
    return descriptor.get.call(this)
  }
}
global.Image = TestImage
global.HTMLElement = class {}
global.ResizeObserver = class {
  constructor(callback) {
    this.callback = callback
  }
  observe(target) {
    this.callback([{ target }])
  }
  disconnect() {}
}
global.document = {
  createElement(name) {
    assert.equal(name, 'canvas')
    const c = native.createCanvas(1, 1)
    c.toBlob = (callback, type, quality) =>
      callback(
        new Blob(
          [
            c.encodeSync(
              type.split('/')[1],
              type === 'image/avif'
                ? { quality: Math.round(quality * 100) }
                : Math.round(quality * 100),
            ),
          ],
          { type },
        ),
      )
    return c
  },
}
URL.createObjectURL = (blob) => {
  const id = 'image-component:' + crypto.randomUUID()
  blobs.set(id, blob)
  return id
}
URL.revokeObjectURL = (id) => blobs.delete(id)
global.fetch = async () => {
  throw new Error('Unexpected network request')
}
const { ImageToolsWorkbench } = require('../components/kits/image-tools/ImageToolsWorkbench.tsx')
const { KITS } = require('../lib/kits/catalog.ts')
let renderer,
  checks = 0
function make(name, color) {
  const c = native.createCanvas(100, 80),
    context = c.getContext('2d')
  context.fillStyle = color
  context.fillRect(0, 0, 100, 80)
  return new File([c.encodeSync('png')], name, { type: 'image/png' })
}
const red = make('red.png', 'red'),
  blue = make('blue.png', 'blue')
async function waitFor(predicate) {
  const until = Date.now() + 10000
  while (!predicate()) {
    if (Date.now() > until) throw new Error('Image workbench did not settle')
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 25))
    })
  }
}
function label(name) {
  return renderer.root
    .findAllByType('label')
    .find((node) => node.findAllByType('span').some((span) => span.props.children === name))
}
async function change(name, value) {
  const node = label(name),
    control = node.findAll((child) => ['input', 'select', 'textarea'].includes(child.type))[0]
  await act(async () => control.props.onChange({ target: { value, checked: value === 'true' } }))
}
async function mount(slug, files = []) {
  await act(async () => {
    renderer = create(
      React.createElement(ImageToolsWorkbench, { kit: KITS.find((kit) => kit.slug === slug) }),
      { createNodeMock: () => ({ clientWidth: 800, clientHeight: 600, focus() {} }) },
    )
  })
  if (files.length) {
    await act(async () =>
      renderer.root
        .findAllByType('input')
        .find((node) => node.props.type === 'file')
        .props.onChange({ target: { files, value: 'test' } }),
    )
    await waitFor(() =>
      slug === 'image-viewer'
        ? renderer.root
            .findAllByType('dd')
            .some(
              (node) =>
                Array.isArray(node.props.children) && node.props.children.join('') === '100 × 80',
            )
        : renderer.root
            .findAllByType('span')
            .some((node) => node.props.children === '100 × 80 source pixels'),
    )
  }
}
async function unmount() {
  await act(async () => renderer.unmount())
}
function check(name, fn) {
  fn()
  checks++
  console.log('ok    ' + name)
}
const resultImage = () =>
  renderer.root.findAllByType('img').find((node) => node.props.alt.endsWith(' result'))
const selected = () =>
  renderer.root.findByProps({
    'aria-label': 'Selected image area. Drag to move, or use arrow keys.',
  })
;(async () => {
  await mount('image-crop', [red])
  await change('Aspect ratio', '1:1')
  check('aspect selection matches the cropped pixels and drag handlers retain bounds', () => {
    assert.equal(selected().props.style.width, '80%')
    assert.equal(selected().props.style.left, '10%')
  })
  const event = {
    button: 0,
    clientX: 0,
    clientY: 0,
    preventDefault() {},
    stopPropagation() {},
    pointerId: 1,
    currentTarget: { setPointerCapture() {} },
  }
  await act(async () => selected().props.onPointerDown(event))
  await act(async () => selected().props.onPointerMove({ ...event, clientX: 5 }))
  await act(async () => selected().props.onPointerUp())
  check('crop selection moves in source-image coordinates', () =>
    assert.equal(selected().props.style.left, '15%'),
  )
  await unmount()
  await mount('image-resize', [red])
  await change('Width (0 = original)', '200')
  check('the aspect lock updates the paired dimension before export', () =>
    assert.equal(label('Height (0 = proportional)').findByType('input').props.value, '160'),
  )
  await change('Resize by', 'percent')
  await change('Scale (%)', '50')
  await waitFor(() => !!resultImage())
  const resized = await native.loadImage(
    Buffer.from(await blobs.get(resultImage().props.src).arrayBuffer()),
  )
  check('the percentage control reaches the real raster export', () => {
    assert.equal(resized.width, 50)
    assert.equal(resized.height, 40)
  })
  await unmount()
  await mount('image-compare', [red, blue])
  const range = renderer.root.findByProps({ 'aria-label': 'Image comparison position' })
  await act(async () => range.props.onChange({ target: { value: '25' } }))
  check('the comparison slider updates the visible clipping boundary immediately', () => {
    const second = renderer.root.findByProps({ alt: 'Second image' })
    assert.equal(second.props.style.clipPath, 'inset(0 75% 0 0)')
  })
  await change('Comparison', 'difference')
  await waitFor(() => !!resultImage())
  await unmount()
  await mount('image-viewer', [red, blue])
  await act(async () => renderer.root.findByProps({ 'aria-label': 'Zoom in' }).props.onClick())
  check('viewer zoom is applied to the rendered image transform', () =>
    assert.ok(
      renderer.root.findByProps({ alt: 'red.png' }).props.style.transform.includes('scale(1.25)'),
    ),
  )
  await act(async () =>
    renderer.root
      .findByProps({ 'aria-label': 'Image Viewer image workspace' })
      .props.onKeyDown({ key: 'ArrowRight', target: {}, preventDefault() {} }),
  )
  await waitFor(() => renderer.root.findAllByType('dd')[0]?.props.children === 'blue.png')
  check('keyboard navigation switches the selected source file', () =>
    assert.equal(renderer.root.findAllByType('dd')[0].props.children, 'blue.png'),
  )
  await unmount()
  await mount('social-image-maker')
  await change('Platform', 'x-header')
  check('platform changes reset the layout guides for the new output dimensions', () =>
    assert.equal(label('Guide left (%)').findByType('input').props.value, '12'),
  )
  await change('Guide left (%)', '20')
  check('safe-area guides are editable independently of export pixels', () =>
    assert.equal(label('Guide left (%)').findByType('input').props.value, '20'),
  )
  await unmount()
  assert.equal(blobs.size, 0, 'all source/result URLs are released on tool exit')
  console.log(`Image workbench: ${checks} component/processor integration scenarios passed.`)
})().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
