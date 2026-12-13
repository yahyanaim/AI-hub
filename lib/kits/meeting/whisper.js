// Copied next to the pinned browser runtime by prepare-kits-assets.mjs.
import { env, pipeline } from './transformers.min.js'

env.allowLocalModels = false
env.useBrowserCache = typeof caches !== 'undefined'
env.backends.onnx.wasm.wasmPaths = new URL('./', self.location.href).href
env.backends.onnx.wasm.numThreads = 1
let transcriber

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') {
      const options = {
        dtype: 'q8',
        device: 'wasm',
        progress_callback(event) {
          if (event.status === 'progress' && event.file.endsWith('.onnx'))
            self.postMessage({
              type: 'loading',
              part: event.file.includes('encoder') ? 'encoder' : 'decoder',
              percent: Math.floor(event.progress),
            })
        },
      }
      // Prefer WASM for quantized models on battery-powered or low-memory devices.
      const model = data.model === 'base' ? 'Xenova/whisper-base' : 'Xenova/whisper-tiny'
      transcriber = await pipeline('automatic-speech-recognition', model, options)
      self.postMessage({ type: 'ready' })
      return
    }
    const { pcm, language, offset } = data
    let energy = 0
    for (const value of pcm) energy += value * value
    const segments = []
    if (pcm.length && Math.sqrt(energy / pcm.length) > 0.001) {
      const result = await transcriber(pcm, {
        language,
        task: 'transcribe',
        return_timestamps: true,
        do_sample: false,
      })
      const duration = pcm.length / 16000
      for (const chunk of result.chunks || []) {
        const start = Math.max(0, chunk.timestamp[0] ?? 0)
        const end = Math.min(duration, chunk.timestamp[1] ?? duration)
        if (chunk.text.trim() && start < duration) {
          segments.push({
            text: chunk.text.trim(),
            speaker: '',
            start: offset + start,
            end: end > start ? offset + end : null,
          })
        }
      }
      if (!segments.length && result.text.trim())
        segments.push({ text: result.text.trim(), speaker: '', start: offset, end: null })
    }
    self.postMessage({ type: 'result', segments })
  } catch {
    self.postMessage({ type: 'error', loading: !transcriber })
  }
}
