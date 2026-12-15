// Pinned Ketab OCR model files (https://huggingface.co/iw4p/ketab-ocr, Apache-2.0).
// Revision and SHA-256 values were checked against the Hub's LFS object ids on 2026-12-10. A download whose hash
// differs is rejected and never cached or executed.
export const HUB_REVISION = 'be242846e44186d500231c10f3ec3f9a5e43c535'
export const HUB_BASE = `https://huggingface.co/iw4p/ketab-ocr/resolve/${HUB_REVISION}/`
export const CACHE_NAME = `aihub-ocr-models-${HUB_REVISION.slice(0, 12)}`

export const MODELS = {
  reader: { path: 'models/v9.onnx', bytes: 23339549, sha256: '7c40152be091cc055e9c01dbf24eefb0fc5444da3c31b6778a3c23bb91c6539c', label: 'Ketab OCR reader v9' },
  lines: { path: 'book/lines.onnx', bytes: 4826590, sha256: '6e58ad7b36ebe196f8dfabc26bb5a47e2dde247d8aba0c084149a00ef67af85e', label: 'Line finder (PP-OCRv5 mobile det)' },
  english: { path: 'book/english.onnx', bytes: 7851242, sha256: '4fe33db7096d5f684c4432f857f395c82a6cdfae783bee493aff207ee1e888fb', label: 'English line reader (PP-OCRv5 en)' },
  couplets: { path: 'book/couplets.onnx', bytes: 7651657, sha256: 'dde9a28ca81d40702cce02293f76321425727a976eb74cddb74b15693f649139', label: 'Couplet model' },
  layout: { path: 'book/layout.onnx', bytes: 171722087, sha256: '64adb853ad237a360abba97dbebd40e57e6074368c1ad6673b11430e9d0a565d', label: 'Layout regions (RT-DETRv2)' },
}
export const CORE = ['reader', 'lines']
export const OPTIONAL = ['english', 'couplets', 'layout']

export async function sha256Hex(buffer) {
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Which of the given models are already in the local cache. */
export async function cachedModels(names) {
  if (typeof caches === 'undefined') return []
  const cache = await caches.open(CACHE_NAME)
  const out = []
  for (const name of names) if (await cache.match(HUB_BASE + MODELS[name].path)) out.push(name)
  return out
}

/**
 * Model bytes from the local cache, or downloaded from the pinned revision with progress, hash-checked and cached.
 * onProgress(loadedBytes) is called while downloading.
 */
export async function loadModel(name, { signal, onProgress } = {}) {
  const spec = MODELS[name]
  if (!spec) throw Error(`Unknown model ${name}`)
  const url = HUB_BASE + spec.path
  const cache = typeof caches !== 'undefined' ? await caches.open(CACHE_NAME).catch(() => null) : null
  const hit = cache ? await cache.match(url) : null
  if (hit) {
    const bytes = await hit.arrayBuffer()
    if (bytes.byteLength === spec.bytes && (await sha256Hex(bytes)) === spec.sha256) { onProgress?.(spec.bytes, true); return bytes }
    await cache.delete(url) // damaged or stale entry
  }
  const response = await fetch(url, { signal, credentials: 'omit', mode: 'cors', referrerPolicy: 'no-referrer' })
  if (!response.ok || !response.body) throw Error(`Could not download ${spec.label} (HTTP ${response.status}).`)
  const declared = Number(response.headers.get('content-length') || 0)
  if (declared && declared !== spec.bytes) throw Error(`${spec.label}: unexpected download size.`)
  const reader = response.body.getReader(), buffer = new Uint8Array(spec.bytes)
  let loaded = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (loaded + value.byteLength > spec.bytes) { reader.cancel().catch(() => {}); throw Error(`${spec.label}: download larger than expected.`) }
    buffer.set(value, loaded)
    loaded += value.byteLength
    onProgress?.(loaded, false)
  }
  if (loaded !== spec.bytes) throw Error(`${spec.label}: incomplete download.`)
  if ((await sha256Hex(buffer.buffer)) !== spec.sha256) throw Error(`${spec.label}: checksum mismatch, file rejected.`)
  if (cache) {
    await cache.put(url, new Response(buffer.slice().buffer, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(spec.bytes) } })).catch(() => {})
  }
  return buffer.buffer
}

export async function clearModelCache() {
  if (typeof caches === 'undefined') return false
  const names = await caches.keys()
  let removed = false
  for (const n of names) if (n.startsWith('aihub-ocr-models-')) removed = (await caches.delete(n)) || removed
  return removed
}
