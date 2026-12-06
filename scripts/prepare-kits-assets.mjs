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
console.log('Prepared local PDF and media workers for Kits.')
