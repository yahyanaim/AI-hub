// Component logic integration with the real processors and a synthetic worker.
// No browser or real files are controlled; CSS is mocked and rendering is not verified.
const assert = require('node:assert/strict')
const React = require('react')
const { act, create } = require('react-test-renderer')
require.extensions['.css'] = (module) => {
  module.exports = { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) }
}
const { KitWorkspace } = require('../components/kits/KitWorkspace.tsx')
const { KITS } = require('../lib/kits/catalog.ts')
const { executeKit } = require('../lib/kits/runtime.ts')
let started = 0
class LocalWorker {
  terminated = false
  constructor() {
    started++
  }
  terminate() {
    this.terminated = true
  }
  postMessage(payload) {
    const data = structuredClone(payload)
    void executeKit(data.kit, data.input)
      .then((result) => {
        if (!this.terminated) this.onmessage?.({ data: { result } })
      })
      .catch((error) => {
        if (!this.terminated) this.onmessage?.({ data: { error: error.message } })
      })
  }
}
global.Worker = LocalWorker
global.fetch = async () => {
  throw new Error('Unexpected network request in component test')
}
async function waitFor(predicate) {
  const until = Date.now() + 5000
  while (!predicate()) {
    if (Date.now() > until) throw new Error('Component result timed out')
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
  }
}
let renderer
async function mount(slug) {
  await act(async () => {
    renderer = create(
      React.createElement(KitWorkspace, { kit: KITS.find((kit) => kit.slug === slug) }),
    )
  })
}
async function unmount() {
  await act(async () => renderer.unmount())
}
const text = () => renderer.root.findByType('pre').props.children
;(async () => {
  await mount('word-counter')
  await waitFor(() =>
    renderer.root.findAllByType('pre').some((node) => node.props.children === '0 words'),
  )
  assert.equal(text(), '0 words')
  const area = renderer.root.findByProps({ id: 'kit-primary-input' })
  await act(async () => area.props.onChange({ target: { value: 'one two three' } }))
  assert.equal(renderer.root.findByProps({ id: 'kit-primary-input' }).props.disabled, false)
  assert.equal(
    renderer.root.findAllByType('button').find((n) => n.props.children?.includes?.('Export'))?.props
      .disabled,
    true,
  )
  await waitFor(() =>
    renderer.root.findAllByType('pre').some((node) => node.props.children === '3 words'),
  )
  assert.equal(text(), '3 words')
  await act(async () => renderer.root.findByProps({ 'aria-label': 'Reset tool' }).props.onClick())
  await waitFor(() =>
    renderer.root.findAllByType('pre').some((node) => node.props.children === '0 words'),
  )
  assert.equal(text(), '0 words')
  await unmount()
  await mount('gradient-generator')
  await waitFor(() => renderer.root.findAllByType('iframe').length > 0)
  assert.match(renderer.root.findByType('iframe').props.srcDoc, /linear-gradient/)
  await act(async () =>
    renderer.root
      .findByProps({ id: 'kit-option-gradientType' })
      .props.onChange({ target: { value: 'radial' } }),
  )
  await waitFor(() =>
    renderer.root
      .findAllByType('iframe')
      .some((node) => node.props.srcDoc.includes('radial-gradient')),
  )
  assert.match(renderer.root.findByType('iframe').props.srcDoc, /radial-gradient/)
  await unmount()
  const before = started
  await mount('http-client')
  assert.equal(started, before)
  assert.ok(renderer.root.findAllByType('button').some((n) => n.props.type === 'submit'))
  await unmount()
  console.log(
    'Component integration passed: typing, pending export gating, reset, live gradient selection and explicit HTTP client.',
  )
})().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
