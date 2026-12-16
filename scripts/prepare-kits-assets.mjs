import { createRequire } from 'node:module'
import { cp, mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
const require = createRequire(import.meta.url)
const root = path.resolve('public/kits-assets')
await mkdir(path.join(root, 'ffmpeg'), { recursive: true })
const packageRoot = (name) => path.dirname(require.resolve(`${name}/package.json`))
const pdf = packageRoot('pdfjs-dist')
await cp(path.join(pdf, 'build/pdf.worker.min.mjs'), path.join(root, 'pdf.worker.min.mjs'))
for (const folder of ['cmaps', 'standard_fonts'])
  await cp(path.join(pdf, folder), path.join(root, folder), { recursive: true })
// The ESM worker loads the single-thread core. No cross-origin isolation headers are needed.
const ffmpeg = path.resolve(path.dirname(require.resolve('@ffmpeg/ffmpeg')), '.')
for (const name of ['worker.js', 'const.js', 'errors.js'])
  await cp(path.join(ffmpeg, name), path.join(root, 'ffmpeg', name))
const core = path.resolve(path.dirname(require.resolve('@ffmpeg/core')), '../esm')
for (const name of ['ffmpeg-core.js', 'ffmpeg-core.wasm'])
  await cp(path.join(core, name), path.join(root, 'ffmpeg', name))
await readFile(path.join(root, 'ffmpeg/ffmpeg-core.wasm'))
// Keep inference and its WASM runtime off the application bundle and on the same origin.
const meeting = path.join(root, 'meeting')
await mkdir(meeting, { recursive: true })
const transformers = path.dirname(require.resolve('@huggingface/transformers'))
await cp(path.join(transformers, '../LICENSE'), path.join(meeting, 'transformers-LICENSE.txt'))
for (const name of ['transformers.min.js', 'ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm'])
  await cp(path.join(transformers, name), path.join(meeting, name))
for (const name of ['whisper.js', 'samples.js'])
  await cp(path.join('lib/kits/meeting', name), path.join(meeting, name))
// OCR Studio: ONNX Runtime Web (pinned in package.json), WebAssembly build only, served from this origin.
const ort = path.resolve('node_modules/onnxruntime-web/dist')
await mkdir(path.join(root, 'ocr'), { recursive: true })
for (const name of ['ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm'])
  await cp(path.join(ort, name), path.join(root, 'ocr', name))
// Code Editor Studio (VS Code Monaco): self-hosted from this origin so KITS_CSP blocks zero CDN calls.
const monacoVs = path.resolve('node_modules/monaco-editor/min/vs')
await cp(monacoVs, path.join(root, 'monaco/vs'), { recursive: true })
console.log('Prepared local PDF, media, meeting, OCR and Monaco VS Code runtimes for Kits.')
