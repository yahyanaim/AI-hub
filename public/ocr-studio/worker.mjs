// OCR Studio worker: runs Ketab OCR (https://github.com/iw4p/ketab-ocr, Apache-2.0) locally with ONNX Runtime Web.
// Nothing leaves the device: page pixels arrive from the page via postMessage and results go back the same way.
// Models come from a pinned Hugging Face revision, are SHA-256 checked and kept in Cache Storage.
import * as P from './imgproc.mjs'
import { analyzePage, detectOrientation } from './page.mjs'
import { onnxMetadata } from './reader.mjs'
import { MODELS, CORE, loadModel, cachedModels, clearModelCache } from './models.mjs'
import { englishInput, englishDecode, coupletFeatures, coupletPairs, layoutInput, layoutRegions } from './extras.mjs'

const RUNTIME = new URL('/kits-assets/ocr/', import.meta.url).href // absolute: the worker may start from a blob URL
const MAX_PIXELS = 2200 * 2200 * 1.2 // upstream renders pages at most 2200 px on the long side
let ort = null
let state = { sessions: {}, loading: null, wanted: new Set(CORE) }
const jobs = new Map()

const post = (msg, transfer) => self.postMessage(msg, transfer || [])

async function runtime() {
  if (ort) return ort
  ort = await import(RUNTIME + 'ort.wasm.min.mjs')
  ort.env.wasm.wasmPaths = RUNTIME
  // Without cross-origin isolation the page cannot share memory with threads: one thread per worker.
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1
  ort.env.wasm.proxy = false
  ort.env.logLevel = 'error'
  return ort
}

async function session(name, bytes) {
  const o = await runtime()
  return o.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })
}

async function ensureModels(names, id) {
  const missing = names.filter((n) => !state.sessions[n])
  if (!missing.length) return
  await runtime()
  const total = missing.reduce((s, n) => s + MODELS[n].bytes, 0), done = {}
  const report = () => post({ type: 'models-progress', id, loaded: Object.values(done).reduce((a, b) => a + b, 0), total, names: missing })
  for (const name of missing) {
    const bytes = await loadModel(name, { onProgress: (loaded) => { done[name] = loaded; report() } })
    post({ type: 'status', id, message: `Starting ${MODELS[name].label}…` })
    const meta = name === 'reader' || name === 'english' ? onnxMetadata(bytes) : {}
    const s = await session(name, bytes)
    state.sessions[name] = { session: s, meta }
  }
}

function models(options) {
  const s = state.sessions, o = ort
  const reader = s.reader
  const alphabet = JSON.parse(reader.meta.alphabet || 'null')
  const lineHeight = Number(reader.meta.line_height || 48)
  if (!Array.isArray(alphabet) || alphabet.some((c) => typeof c !== 'string') || lineHeight < 16 || lineHeight > 128) throw Error('Unsupported Ketab reader metadata.')
  const out = {
    runLines: async (data, dims) => {
      const r = await s.lines.session.run({ [s.lines.session.inputNames[0]]: new o.Tensor('float32', data, dims) })
      const t = r[s.lines.session.outputNames[0]]
      const res = { data: t.data, dims: t.dims }
      return res
    },
    reader: {
      alphabet, lineHeight,
      run: async (data, dims, widths) => {
        const r = await reader.session.run({ image: new o.Tensor('float32', data, dims), widths: new o.Tensor('int64', BigInt64Array.from(widths.map(BigInt)), [widths.length]) })
        return { logprobs: r.logprobs, lengths: r.lengths }
      },
    },
  }
  if (options.english && s.english) {
    const characters = ['', ...JSON.parse(s.english.meta.characters || '[]'), ' ']
    out.english = {
      read: async (gray) => {
        const x = englishInput(gray)
        const r = await s.english.session.run({ [s.english.session.inputNames[0]]: new o.Tensor('float32', x.data, x.dims) })
        const t = r[s.english.session.outputNames[0]]
        return englishDecode(t.data, t.dims[1], t.dims[2], characters)
      },
    }
  }
  if (options.couplets && s.couplets) {
    out.couplets = {
      pairs: async (boxes, texts, width, height, regions, rules) => {
        const x = coupletFeatures(boxes, texts, width, height, regions, rules)
        const r = await s.couplets.session.run({ lines: new o.Tensor('float32', x.f, [1, x.n, x.nf]), pairwise: new o.Tensor('float32', x.g, [1, x.n, x.n, x.np]) })
        return coupletPairs(r.pairs.data, x.n, boxes)
      },
    }
  }
  if (options.layout && s.layout) {
    const labels = JSON.parse(s.layout.meta.labels || '[]')
    out.layout = {
      detect: async (gray) => {
        const size = Number(s.layout.meta.input_size || 640), x = layoutInput(gray, size)
        const r = await s.layout.session.run({ image: new o.Tensor('float32', x.data, x.dims) })
        const [, q, c] = r.logits.dims
        return layoutRegions(r.logits.data, r.boxes.data, q, c, labels, gray.width, gray.height)
      },
    }
  }
  return out
}

/** RGBA ImageBitmap -> gray (Pillow's L conversion: (299 R + 587 G + 114 B) / 1000, rounded). */
function grayFromBitmap(bitmap) {
  const { width, height } = bitmap
  if (!width || !height || width * height > MAX_PIXELS) throw Error('This page is too large to process safely in the browser.')
  const canvas = new OffscreenCanvas(width, height), ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw Error('Canvas is not available in this browser.')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(bitmap, 0, 0)
  const rgba = ctx.getImageData(0, 0, width, height).data, out = new Uint8Array(width * height)
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = (rgba[j] * 19595 + rgba[j + 1] * 38470 + rgba[j + 2] * 7471 + 0x8000) >> 16
  canvas.width = canvas.height = 0
  return P.image(width, height, out)
}

self.onmessage = async (event) => {
  const msg = event.data || {}
  if (msg.type === 'cancel') { jobs.get(msg.id)?.abort(); return }
  if (msg.type === 'status-models') {
    post({ type: 'models-cached', id: msg.id, cached: await cachedModels(Object.keys(MODELS)).catch(() => []) })
    return
  }
  if (msg.type === 'clear-cache') {
    for (const s of Object.values(state.sessions)) await s.session.release?.().catch?.(() => {})
    state.sessions = {}
    post({ type: 'cache-cleared', id: msg.id, ok: await clearModelCache().catch(() => false) })
    return
  }
  if (msg.type === 'load') {
    try {
      const names = [...CORE, ...(msg.options?.english ? ['english'] : []), ...(msg.options?.couplets ? ['couplets'] : []), ...(msg.options?.layout ? ['layout'] : [])]
      await ensureModels(names, msg.id)
      post({ type: 'ready', id: msg.id, loaded: Object.keys(state.sessions), runtime: 'wasm', threads: ort.env.wasm.numThreads })
    } catch (e) {
      post({ type: 'error', id: msg.id, error: e instanceof Error ? e.message : 'Could not load the OCR models.' })
    }
    return
  }
  if (msg.type !== 'page') return
  const { id, bitmap, options = {} } = msg
  const controller = new AbortController()
  jobs.set(id, controller)
  const start = performance.now()
  try {
    let gray = grayFromBitmap(bitmap)
    bitmap.close?.()
    const names = [...CORE, ...(options.english ? ['english'] : []), ...(options.couplets ? ['couplets'] : []), ...(options.layout ? ['layout'] : [])]
    await ensureModels(names, id)
    const m = models(options)
    let rotation = 0
    if (options.autoOrient) {
      post({ type: 'progress', id, stage: 'orientation' })
      rotation = await detectOrientation(gray, m)
      if (rotation) gray = P.rotate(gray, rotation)
    }
    const page = await analyzePage(gray, m, {
      signal: controller.signal,
      onProgress: (p) => post({ type: 'progress', id, ...p }),
    })
    post({ type: 'result', id, page: { ...page, autoRotation: rotation, elapsed: performance.now() - start } })
  } catch (e) {
    const aborted = controller.signal.aborted
    post({ type: 'error', id, aborted, error: aborted ? 'Cancelled.' : e instanceof Error ? e.message : 'OCR processing failed.' })
  } finally {
    jobs.delete(id)
    bitmap?.close?.()
  }
}
