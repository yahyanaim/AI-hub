// Component state/handlers with a controlled PDF.js proxy and native Canvas.
// No browser is automated and these tests do not certify visual layout/fullscreen.
const assert = require('node:assert/strict'),
  path = require('node:path'),
  React = require('react')
const { act, create } = require('react-test-renderer'),
  native = require('@napi-rs/canvas')
require.extensions['.css'] = (module) => {
  module.exports = { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) }
}
global.HTMLElement = class {}
global.window = { devicePixelRatio: 1 }
let currentFullscreen = null,
  fullscreenListeners = new Set(),
  downloads = [],
  destroyed = 0
const blobs = new Map()
URL.createObjectURL = (blob) => {
  const id = 'pdf-fixture:' + crypto.randomUUID()
  blobs.set(id, blob)
  return id
}
URL.revokeObjectURL = (id) => blobs.delete(id)
global.ImageData = native.ImageData
global.ResizeObserver = class {
  constructor(callback) {
    this.callback = callback
  }
  observe(target) {
    this.callback([{ contentRect: { width: 800, height: 600 }, target }])
  }
  disconnect() {}
}
global.document = {
  get fullscreenElement() {
    return currentFullscreen
  },
  addEventListener(name, callback) {
    if (name === 'fullscreenchange') fullscreenListeners.add(callback)
  },
  removeEventListener(name, callback) {
    if (name === 'fullscreenchange') fullscreenListeners.delete(callback)
  },
  async exitFullscreen() {
    currentFullscreen = null
    fullscreenListeners.forEach((callback) => callback())
  },
  createElement(name) {
    if (name === 'a')
      return {
        href: '',
        download: '',
        click() {
          downloads.push({ name: this.download, blob: blobs.get(this.href) })
        },
      }
    assert.equal(name, 'canvas')
    const c = native.createCanvas(1, 1)
    c.toBlob = (callback, type) => callback(new Blob([c.encodeSync(type.split('/')[1])], { type }))
    return c
  },
}
function viewport(scale, rotation = 0) {
  const swapped = rotation % 180 !== 0,
    w = swapped ? 160 : 200,
    h = swapped ? 200 : 160
  return {
    width: w * scale,
    height: h * scale,
    convertToViewportPoint(x, y) {
      return [x * scale, (h - y) * scale]
    },
  }
}
const mockPDF = async (file) => ({
  numPages: file.name.includes('short') ? 2 : 3,
  destroy: async () => {
    destroyed++
  },
  getPage: async (index) => ({
    rotate: 0,
    getViewport: ({ scale, rotation }) => viewport(scale, rotation),
    getTextContent: async () => ({
      items: [
        {
          str: index === 3 ? 'Last searchable page' : 'Hello searchable PDF ' + index,
          hasEOL: true,
          transform: [10, 0, 0, 10, 10, 130],
          width: 130,
          height: 10,
        },
      ],
    }),
    render: ({ canvasContext, viewport: view }) => {
      canvasContext.fillStyle = 'white'
      canvasContext.fillRect(0, 0, view.width, view.height)
      canvasContext.fillStyle = file.name.includes('changed') && index === 2 ? 'red' : 'blue'
      canvasContext.fillRect(
        view.width * 0.15,
        view.height * 0.5,
        view.width * 0.25,
        view.height * 0.25,
      )
      return { promise: Promise.resolve(), cancel() {} }
    },
  }),
})
const { PdfViewerWorkbench } = require('../components/kits/pdf-tools/PdfViewerWorkbench.tsx'),
  { KITS } = require('../lib/kits/catalog.ts')
let renderer,
  checks = 0
const texts = () => JSON.stringify(renderer.toJSON())
const button = (name) =>
  renderer.root.findAllByType('button').find((node) => node.props.children === name)
const field = (name) =>
  renderer.root
    .findAllByType('label')
    .find((node) => node.props.children[0] === name)
    ?.findAll((node) => ['input', 'select'].includes(node.type))[0]
async function wait(predicate) {
  const end = Date.now() + 7000
  while (!predicate()) {
    if (Date.now() > end)
      throw new Error('PDF component did not settle: ' + texts().slice(0, 10000))
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)))
  }
}
async function mount(slug, files) {
  await act(async () => {
    renderer = create(
      React.createElement(PdfViewerWorkbench, {
        kit: KITS.find((kit) => kit.slug === slug),
        openPDF: mockPDF,
      }),
      {
        createNodeMock: (element) => {
          if (element.type === 'canvas') return native.createCanvas(1, 1)
          const mock = {
            focus() {},
            getBoundingClientRect() {
              return { width: 200, height: 160, left: 0, top: 0 }
            },
            async requestFullscreen() {
              currentFullscreen = mock
              fullscreenListeners.forEach((callback) => callback())
            },
          }
          return mock
        },
      },
    )
  })
  await act(async () =>
    renderer.root
      .findAllByType('input')
      .find((node) => node.props.type === 'file')
      .props.onChange({ target: { files, value: 'fixture' } }),
  )
  await wait(
    () => renderer.root.findAllByType('canvas').length > 0 && !texts().includes('Rendering…'),
  )
}
async function unmount() {
  await act(async () => renderer.unmount())
}
function check(name, action) {
  action()
  checks++
  console.log('PASS ' + name)
}
const a = new File(['fixture'], 'original.pdf', { type: 'application/pdf' }),
  b = new File(['fixture'], 'changed-short.pdf', { type: 'application/pdf' })
;(async () => {
  await mount('pdf-viewer', [a])
  await act(async () =>
    field('Search all pages').props.onChange({ target: { value: 'searchable' } }),
  )
  await wait(() => texts().includes('3 matches'))
  check('search indexes all pages and exposes each result', () => {
    assert.ok(
      renderer.root
        .findAllByType('button')
        .some((node) => node.props.title?.trim() === 'Last searchable page'),
    )
    assert.ok(texts().includes('Last searchable page'))
  })
  const lastResult = renderer.root
    .findAllByType('button')
    .find((node) => node.props.title?.trim() === 'Last searchable page')
  await act(async () => lastResult.props.onClick())
  await wait(() => renderer.root.findByProps({ 'aria-label': 'PDF page 3' }))
  check('search result navigation opens the matching page', () =>
    assert.equal(renderer.root.findByProps({ 'aria-label': 'Page number' }).props.value, 3),
  )
  await act(async () => button('+').props.onClick())
  await wait(() => !texts().includes('Rendering…'))
  const pageNode = renderer.root
    .findAllByType('div')
    .find((node) => node.props.className === 'page ')
  check('zoom changes CSS page size independently of native raster pixels', () =>
    assert.equal(pageNode.props.style.width, 250),
  )
  await act(async () => button('Fullscreen').props.onClick())
  check('fullscreen API state updates controls', () => assert.ok(button('Exit fullscreen')))
  await unmount()
  await mount('pdf-presentation', [a])
  const workspace = renderer.root
    .findAllByType('div')
    .find((node) => node.props.onKeyDown && node.props.tabIndex === 0)
  await act(async () =>
    workspace.props.onKeyDown({ key: 'End', target: null, preventDefault() {} }),
  )
  check('presentation keyboard can navigate to the last slide', () =>
    assert.equal(renderer.root.findByProps({ 'aria-label': 'Page number' }).props.value, 3),
  )
  await act(async () =>
    workspace.props.onKeyDown({ key: 'Home', target: null, preventDefault() {} }),
  )
  await act(async () => button('Play presentation').props.onClick())
  check('presentation playback is controlled and pausable', () =>
    assert.ok(button('Pause presentation')),
  )
  await act(async () =>
    workspace.props.onKeyDown({ key: 'Escape', target: null, preventDefault() {} }),
  )
  check('Escape pauses automatic slide navigation', () => assert.ok(button('Play presentation')))
  await unmount()
  await mount('pdf-screenshot', [a])
  await act(async () => button('Select full page').props.onClick())
  await act(async () => button('Save PNG').props.onClick())
  await wait(() => downloads.length > 0)
  const screenshot = await native.loadImage(Buffer.from(await downloads[0].blob.arrayBuffer()))
  check('screenshot rerenders a genuine PNG at selected dpi', () => {
    assert.equal(screenshot.width, 400)
    assert.equal(screenshot.height, 320)
    assert.equal(downloads[0].blob.type, 'image/png')
  })
  const region = renderer.root.findByProps({ 'aria-label': 'Screenshot selection' }),
    event = {
      button: 0,
      clientX: 0,
      clientY: 0,
      preventDefault() {},
      stopPropagation() {},
      pointerId: 1,
      currentTarget: { setPointerCapture() {} },
    }
  await act(async () => button('Reset selection').props.onClick())
  await act(async () => region.props.onPointerDown(event))
  await act(async () => region.props.onPointerMove({ ...event, clientX: 10, clientY: 8 }))
  check('region drag moves in page percentage coordinates', () =>
    assert.equal(
      renderer.root.findByProps({ 'aria-label': 'Screenshot selection' }).props.style.left,
      '15%',
    ),
  )
  await unmount()
  await mount('pdf-compare', [a, b])
  await act(async () =>
    field('Comparison view').props.onChange({ target: { value: 'difference' } }),
  )
  check('difference view uses a dedicated computed pixel canvas', () =>
    assert.ok(renderer.root.findByProps({ 'aria-label': 'Absolute RGB pixel differences' })),
  )
  await act(async () => button('Analyze all pages').props.onClick())
  await wait(() => !!button('Download JSON report'))
  await act(async () => button('Download JSON report').props.onClick())
  const output = JSON.parse(
    await downloads.find((item) => item.name === 'pdf-comparison.json').blob.text(),
  )
  check('all-page report includes changed pixels and the missing page', () => {
    assert.equal(output.summary.pagesCompared, 3)
    assert.equal(output.summary.pagesChanged, 2)
    assert.equal(output.summary.missingPages, 1)
    assert.equal(output.pages[0].score.changedPixels, 0)
    assert.ok(output.pages[1].score.changedPixels > 0)
  })
  await unmount()
  check('PDF documents are destroyed when workbenches unmount', () => assert.equal(destroyed, 5))
  console.log(`${checks} PDF workbench component scenarios passed`)
})().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
