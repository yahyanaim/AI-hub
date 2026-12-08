// React handlers and lifecycle with synthetic browser APIs. No browser automation.
const assert = require('node:assert/strict'),
  React = require('react'),
  { create, act } = require('react-test-renderer'),
  { DOMParser: Parser } = require('linkedom')
require.extensions['.css'] = (module) => {
  module.exports = { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) }
}
global.document = new Parser().parseFromString('<html><body></body></html>', 'text/html')
global.DOMParser = class {
  parseFromString(text, type) {
    return new Parser().parseFromString(
      /<html[\s>]/i.test(text) ? text : `<html><head></head><body>${text}</body></html>`,
      type,
    )
  }
}
const {
    PrintDocumentWorkbench,
  } = require('../components/kits/pdf-tools/PrintDocumentWorkbench.tsx'),
  { MediaRecorderWorkbench } = require('../components/kits/media-tools/MediaRecorderWorkbench.tsx')
const { handOffKitFiles } = require('../lib/kits/file-handoff.ts')
let renderer,
  checks = 0,
  printed = 0
const button = (name) =>
  renderer.root.findAllByType('button').find((node) => node.children.join('') === name)
async function check(label, run) {
  await run()
  checks++
  console.log('ok    ' + label)
}
async function settle(predicate) {
  for (let n = 0; n < 100; n++) {
    if (predicate()) return
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5))
    })
  }
  throw new Error('Component did not settle')
}
const frame = () => ({
  contentWindow: {
    document: { fonts: { ready: Promise.resolve() }, images: [] },
    focus() {},
    print() {
      printed++
    },
  },
})
const blobs = new Map()
URL.createObjectURL = (blob) => {
  const url = 'test:' + crypto.randomUUID()
  blobs.set(url, blob)
  return url
}
URL.revokeObjectURL = (url) => blobs.delete(url)
async function main() {
  await check(
    'opened source edits reach the printable document instead of the original file',
    async () => {
      await act(async () => {
        renderer = create(
          React.createElement(PrintDocumentWorkbench, {
            kit: { slug: 'html-to-pdf', name: 'HTML to PDF' },
          }),
          { createNodeMock: (node) => (node.type === 'iframe' ? frame() : null) },
        )
      })
      await act(async () =>
        renderer.root
          .findByProps({ type: 'file' })
          .props.onChange({ target: { files: [new File(['<h1>Original</h1>'], 'test.html')] } }),
      )
      await settle(() => renderer.root.findByType('textarea').props.value.includes('Original'))
      await act(async () =>
        renderer.root
          .findByType('textarea')
          .props.onChange({ target: { value: '<h1>Edited العربية</h1>' } }),
      )
      await act(async () => button('Preview').props.onClick())
      await settle(() => renderer.root.findAllByType('iframe').length > 0)
      assert.match(renderer.root.findByType('iframe').props.srcDoc, /<h1>Edited العربية<\/h1>/)
      assert.doesNotMatch(renderer.root.findByType('iframe').props.srcDoc, /Original/)
      assert.equal(button('Print / Save PDF').props.disabled, true)
      await act(async () => renderer.root.findByType('iframe').props.onLoad())
      await act(async () => button('Print / Save PDF').props.onClick())
      assert.equal(printed, 1)
      await act(async () =>
        renderer.root.findByType('textarea').props.onChange({ target: { value: 'new' } }),
      )
      assert.equal(renderer.root.findAllByType('iframe').length, 0)
      assert.equal(button('Print / Save PDF').props.disabled, true)
      await act(async () => renderer.unmount())
    },
  )
  await check(
    'print workbench consumes its file handoff once and does not overwrite newer input',
    async () => {
      let resolveText
      const late = new File(['late'], 'late.txt')
      late.text = () =>
        new Promise((resolve) => {
          resolveText = resolve
        })
      handOffKitFiles('text-to-pdf', [late])
      await act(async () => {
        renderer = create(
          React.createElement(PrintDocumentWorkbench, {
            kit: { slug: 'text-to-pdf', name: 'Text to PDF' },
          }),
        )
      })
      await act(async () =>
        renderer.root.findByType('textarea').props.onChange({ target: { value: 'Typed now' } }),
      )
      await act(async () => resolveText('Late original'))
      assert.equal(renderer.root.findByType('textarea').props.value, 'Typed now')
      await act(async () => renderer.unmount())
    },
  )
  await check(
    'DOCX preview stays disabled until a file is chosen and rejects oversized input',
    async () => {
      await act(async () => {
        renderer = create(
          React.createElement(PrintDocumentWorkbench, {
            kit: { slug: 'docx-to-pdf', name: 'Word to PDF' },
          }),
        )
      })
      assert.equal(button('Preview').props.disabled, true)
      const file = new File(['x'], 'big.docx')
      Object.defineProperty(file, 'size', { value: 17 * 1024 * 1024 })
      await act(async () =>
        renderer.root.findByProps({ type: 'file' }).props.onChange({ target: { files: [file] } }),
      )
      await act(async () => button('Preview').props.onClick())
      await settle(() => renderer.root.findAllByProps({ role: 'alert' }).length > 0)
      assert.match(renderer.root.findByProps({ role: 'alert' }).children.join(''), /16 MB/)
      await act(async () => renderer.unmount())
    },
  )
  const timers = new Map(),
    realInterval = global.setInterval,
    realClear = global.clearInterval
  let timerId = 0
  global.setInterval = (fn) => {
    const id = ++timerId
    timers.set(id, fn)
    return id
  }
  global.clearInterval = (id) => timers.delete(id)
  const track = (kind) => ({
    kind,
    stopped: false,
    stop() {
      this.stopped = true
    },
    addEventListener() {},
  })
  class Stream {
    constructor(tracks) {
      this.tracks = tracks
    }
    getTracks() {
      return this.tracks
    }
    getAudioTracks() {
      return this.tracks.filter((t) => t.kind === 'audio')
    }
    getVideoTracks() {
      return this.tracks.filter((t) => t.kind === 'video')
    }
  }
  let activeTracks = [],
    pendingMedia
  Object.defineProperty(global, 'navigator', {
    configurable: true,
    value: {
      mediaDevices: {
        getUserMedia: async ({ video, audio }) => {
          if (pendingMedia) return pendingMedia
          activeTracks = [...(video ? [track('video')] : []), ...(audio ? [track('audio')] : [])]
          return new Stream(activeTracks)
        },
      },
    },
  })
  class Recorder {
    static instances = []
    static isTypeSupported(mime) {
      return mime.startsWith('audio/webm') || mime.startsWith('video/webm')
    }
    constructor(stream, { mimeType }) {
      this.stream = stream
      this.mimeType = mimeType
      this.state = 'inactive'
      Recorder.instances.push(this)
    }
    start() {
      this.state = 'recording'
    }
    pause() {
      this.state = 'paused'
    }
    resume() {
      this.state = 'recording'
    }
    stop() {
      if (this.state === 'inactive') throw new Error('Double stop')
      this.state = 'inactive'
      this.ondataavailable?.({ data: new Blob(['real chunks'], { type: this.mimeType }) })
      this.onstop?.()
    }
  }
  global.MediaRecorder = Recorder
  global.MediaStream = Stream
  const mount = async (slug) =>
    act(async () => {
      renderer = create(React.createElement(MediaRecorderWorkbench, { kit: { slug } }), {
        createNodeMock: (node) =>
          node.type === 'video'
            ? {
                srcObject: null,
                play: async () => {},
                readyState: 2,
                videoWidth: 640,
                videoHeight: 480,
              }
            : null,
      })
    })
  await check(
    'voice recording supports pause/resume/download and stops device tracks on completion',
    async () => {
      await mount('voice-recorder')
      await act(async () => button('Start recording').props.onClick())
      await settle(() => !!button('Pause'))
      await act(async () => button('Pause').props.onClick())
      assert.equal(Recorder.instances.at(-1).state, 'paused')
      await act(async () => button('Resume').props.onClick())
      assert.equal(Recorder.instances.at(-1).state, 'recording')
      await act(async () => button('Stop recording').props.onClick())
      await settle(() => !!button('Start recording'))
      assert.ok(activeTracks.every((t) => t.stopped))
      assert.match(renderer.root.findByType('a').props.download, /\.webm$/)
      assert.equal(blobs.size, 1)
      await act(async () => renderer.unmount())
      assert.equal(blobs.size, 0)
      assert.equal(timers.size, 0)
    },
  )
  await check(
    'leaving while a capture permission prompt is pending stops the late stream',
    async () => {
      let resolve
      pendingMedia = new Promise((yes) => {
        resolve = yes
      })
      await mount('voice-recorder')
      await act(async () => button('Start recording').props.onClick())
      await act(async () => renderer.unmount())
      const late = track('audio')
      await act(async () => resolve(new Stream([late])))
      assert.equal(late.stopped, true)
      pendingMedia = null
    },
  )
  await check('webcam countdown can be cancelled and closing releases the camera', async () => {
    await mount('webcam-photo')
    await act(async () => button('Open camera').props.onClick())
    await settle(() => !!button('Capture photo'))
    await act(async () => button('Capture photo').props.onClick())
    assert.ok(button('Cancel countdown'))
    assert.equal(timers.size, 1)
    await act(async () => button('Cancel countdown').props.onClick())
    assert.equal(timers.size, 0)
    assert.ok(button('Capture photo'))
    await act(async () => button('Close camera').props.onClick())
    assert.ok(activeTracks.every((t) => t.stopped))
    assert.equal(timers.size, 0)
    await act(async () => renderer.unmount())
  })
  global.setInterval = realInterval
  global.clearInterval = realClear
  console.log(
    `\n${checks} print/recorder component lifecycle scenarios passed with synthetic browser APIs. Browser rendering and real permission dialogs are unverified.`,
  )
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
