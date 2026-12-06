import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { cp, mkdir, open, readFile, rm, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { gzipSync } from 'node:zlib'
import { unzipSync } from 'fflate'
import path from 'node:path'
import { readPackageMetadata, unpackData, unpackSelectedFiles } from './latex-data.mjs'

const VERSION = '1.4.1'
const ARCHIVE_SHA = '4f63731fe4ec9238d877846074ab424350add6f6e956944def389e6752d2c78b'
const RELEASE = `https://github.com/TeXlyre/texlyre-busytex/releases/download/assets-v${VERSION}/busytex-assets.tar.gz`
const output = path.resolve(`public/latex-assets/${VERSION}-aihub.2`)
const cache = path.resolve('.next/cache/latex')
const stamp = `aihub-${VERSION}-${ARCHIVE_SHA}-supplement-v5`
await mkdir(cache, { recursive: true })
try {
  if ((await readFile(path.join(output, 'prepared.txt'), 'utf8')) === stamp) {
    console.log(`LaTeX ${VERSION} assets are ready.`)
    process.exit(0)
  }
} catch {}
const archive = process.env.LATEX_ASSET_ARCHIVE || path.join(cache, 'busytex-assets.tar.gz')
async function digest(file) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}
let valid = false
try {
  valid = (await digest(archive)) === ARCHIVE_SHA
} catch {}
if (!valid) {
  if (process.env.LATEX_ASSET_ARCHIVE) throw new Error('LaTeX archive SHA-256 mismatch.')
  console.log('Downloading the pinned TeX runtime (first build only)…')
  const response = await fetch(RELEASE, { signal: AbortSignal.timeout(240000) })
  if (!response.ok || !response.body)
    throw new Error(`TeX asset download failed: ${response.status}`)
  await pipeline(Readable.fromWeb(response.body), createWriteStream(archive))
  if ((await digest(archive)) !== ARCHIVE_SHA) throw new Error('LaTeX archive SHA-256 mismatch.')
}
const stage = path.join(cache, 'unpack')
await rm(stage, { recursive: true, force: true })
await mkdir(stage, { recursive: true })
const runtimeFiles = [
  'busytex_worker.js',
  'busytex_pipeline.js',
  'busytex_biber.js',
  'busytex.js',
  'busytex.wasm',
  'texlive-basic.js',
  'texlive-basic.data',
  'versions.txt',
]
execFileSync('tar', [
  '-xzf',
  archive,
  '-C',
  stage,
  '--strip-components=1',
  ...[
    ...runtimeFiles,
    'texlive-recommended.js',
    'texlive-recommended.data',
    'texlive-extra.js',
    'texlive-extra.data',
  ].map((file) => `busytex/${file}`),
])
await rm(output, { recursive: true, force: true })
await mkdir(output, { recursive: true })
for (const file of runtimeFiles) await cp(path.join(stage, file), path.join(output, file))
await cp('lib/latex/worker.js', path.join(output, 'aihub_worker.js'))

// Recommended is not a superset of basic (Arabic's bidi lives in basic).
// Ship their union without duplicating fonts/formats or a >100 MB static file.
const basic = readPackageMetadata(await readFile(path.join(stage, 'texlive-basic.js'), 'utf8'))
const existing = new Set(basic.files.map((file) => file.filename))
const recommended = unpackData(
  await readFile(path.join(stage, 'texlive-recommended.js'), 'utf8'),
  await readFile(path.join(stage, 'texlive-recommended.data')),
)
const files = recommended.files.filter((file) => !existing.has(file.filename))
const chunks = []
const index = []
let position = 0
for (const file of files) {
  const bytes = recommended.bytes.subarray(file.start, file.end)
  chunks.push(bytes)
  index.push([file.filename, position, position + bytes.byteLength])
  position += bytes.byteLength
}
// Bidi needs zref, which upstream places in the much larger extra bundle.
// Read only those blocks at build time instead of shipping that entire bundle.
const extra = await open(path.join(stage, 'texlive-extra.data'))
let zref
try {
  zref = await unpackSelectedFiles(
    await readFile(path.join(stage, 'texlive-extra.js'), 'utf8'),
    async (start, size) => {
      const buffer = Buffer.alloc(size)
      await extra.read(buffer, 0, size, start)
      return buffer
    },
    (file) => file.filename.includes('/tex/latex/zref/'),
  )
} finally {
  await extra.close()
}
if (!zref.length) throw new Error('The pinned runtime does not include zref.')
for (const { filename, bytes } of zref) {
  chunks.push(bytes)
  index.push([filename, position, position + bytes.byteLength])
  files.push({ filename })
  position += bytes.byteLength
}
const bidiArchive = await readFile('public/latex-source/bidi-26.01.08.tds.zip')
if (
  createHash('sha256').update(bidiArchive).digest('hex') !==
  '0c191f8035ab9b10d454b436fb52a91eb22f8dfbbfc4a15c7d89d737c7174587'
)
  throw new Error('Bidi archive SHA-256 mismatch.')
for (const [name, bytes] of Object.entries(unzipSync(bidiArchive))) {
  if (!name.startsWith('tex/') || name.endsWith('/')) continue
  const filename = '/texlive/texmf-dist/' + name
  chunks.push(bytes)
  index.push([filename, position, position + bytes.byteLength])
  files.push({ filename })
  position += bytes.byteLength
}
const supplement = gzipSync(Buffer.concat(chunks), { level: 9 })
await writeFile(path.join(output, 'texlive-supplement.data.gz'), supplement)
const directories = new Map()
for (const file of [...basic.files, ...files]) {
  const prefix = '/texlive/texmf-dist/'
  if (!file.filename.startsWith(prefix)) continue
  const relative = file.filename.slice(prefix.length)
  const directory = path.posix.dirname(relative)
  if (!directories.has(directory)) directories.set(directory, new Set())
  directories.get(directory).add(path.posix.basename(relative))
}
const database =
  '% ls-R -- generated by AIHubTools for the union of basic and recommended.\n' +
  [...directories.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(
      ([directory, names]) =>
        `\n./${directory === '.' ? '' : directory}:\n${[...names].sort().join('\n')}\n`,
    )
    .join('')
await writeFile(path.join(output, 'texlive-union.lsr'), database)
// This original loader uses only Emscripten's filesystem interface, not the SDK.
const loader = `// AIHubTools supplemental TeX files, generated by scripts/prepare-latex-assets.mjs.
// Sources and individual licenses: https://www.tug.org/texlive/copying.html
BusytexPipeline.preRun ||= [];
BusytexPipeline.preRun.push(function(Module) {
  const dependency = 'aihub-tex-supplement';
  Module.addRunDependency(dependency);
  const url = new URL('texlive-supplement.data.gz', self.location.href);
  (async () => {
    let cache;
    try { cache = await caches.open('aihub-tex-${VERSION}-v5'); } catch {}
    let response = await cache?.match(url);
    if (!response) {
      response = await fetch(url);
      if (response.ok && cache) {
        try { await cache.put(url, response.clone()); } catch {}
      }
    }
    if (!response.ok) throw new Error('Supplement download failed: ' + response.status);
    const bytes = new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    for (const [filename, start, end] of ${JSON.stringify(index)}) {
      const slash = filename.lastIndexOf('/');
      const directory = filename.slice(0, slash);
      Module.FS.mkdirTree(directory);
      Module.FS.writeFile(filename, bytes.subarray(start, end));
    }
    Module.removeRunDependency(dependency);
  })().catch(error => self.postMessage({exception: 'TeX package loading failed: ' + error.message}));
});
`
await writeFile(path.join(output, 'texlive-supplement.js'), loader)
await writeFile(path.join(output, 'prepared.txt'), stamp)
await rm(stage, { recursive: true, force: true })
console.log(
  `Prepared TeX ${VERSION}: basic + ${files.length} supplemental files (${(supplement.length / 1e6).toFixed(1)} MB compressed).`,
)
