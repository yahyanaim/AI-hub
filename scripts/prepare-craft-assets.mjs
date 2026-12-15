import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'
import path from 'node:path'

const APPS = [
  {
    id: 'wordcraft',
    title: 'WordCraft',
    version: '0.21.0',
    zipName: 'wordcraft-web-0.21.0.zip',
    sha256: '56bb1f196094694004d5439115df44375d40f852d810f1506e2b443fa4451b3f',
    url: 'https://github.com/storytold/wordcraft/releases/download/v0.21.0/wordcraft-web-0.21.0.zip',
    canvasId: 'wordcraft_canvas',
    bgLight: '#f4f4f5',
    bgDark: '#18181b',
  },
  {
    id: 'pdfcraft',
    title: 'PdfCraft',
    version: '0.23.2',
    zipName: 'pdfcraft-web-0.23.2.zip',
    sha256: 'b5e754838b000e4ad1633cfe9f73b268a3a1dc905ffcfbfdbadd530c9358dedb',
    url: 'https://github.com/storytold/pdfcraft/releases/download/v0.23.2/pdfcraft-web-0.23.2.zip',
    canvasId: 'pdfcraft',
    bgLight: '#f1f1f3',
    bgDark: '#19191c',
  },
]

const CACHE_DIR = path.resolve('.next/cache/craft')
const OUT_ROOT = path.resolve('public/craft-assets')
const STAMP_VERSION = 'aihub-craft-v2'

async function digest(file) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

async function gzipFile(src, dest) {
  await pipeline(createReadStream(src), createGzip({ level: 6 }), createWriteStream(dest))
}

function buildLoaderHtml({ id, title, jsFile, wasmGzFile, wasmGzBytes, canvasId, bgLight, bgDark, extraHead }) {
  const mb = (wasmGzBytes / (1024 * 1024)).toFixed(1)
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no" />
  <title>${title} — AIHubTools</title>
  ${extraHead}
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: ${bgLight}; font-family: system-ui, -apple-system, sans-serif; }
    @media (prefers-color-scheme: dark) { html, body { background: ${bgDark}; color: #e4e4e7; } }
    canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; outline: none; }
    #craft_loader { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; z-index: 10; pointer-events: none; transition: opacity 0.25s ease; }
    #craft_loader.done { opacity: 0; }
    .loader-title { font-size: 15px; font-weight: 700; color: #18181b; }
    .loader-sub { font-size: 12px; color: #71717a; }
    .loader-bar { width: 220px; height: 6px; border-radius: 999px; background: rgba(113,113,122,0.2); overflow: hidden; }
    .loader-fill { width: 8%; height: 100%; border-radius: 999px; background: linear-gradient(90deg, #ff7b1a, #e55600); transition: width 0.15s ease; }
    @media (prefers-color-scheme: dark) { .loader-title { color: #f4f4f5; } .loader-sub { color: #a1a1aa; } }
  </style>
</head>
<body>
  <canvas id="${canvasId}"></canvas>
  <div id="craft_loader" role="status" aria-live="polite">
    <div class="loader-title">Loading ${title}…</div>
    <div class="loader-bar"><div id="craft_fill" class="loader-fill"></div></div>
    <div id="craft_sub" class="loader-sub">Preparing local WebAssembly engine (${mb} MB once, cached offline)…</div>
  </div>
  <script type="module">
    import init, * as bindings from './${jsFile}';
    const fill = document.getElementById('craft_fill');
    const sub = document.getElementById('craft_sub');
    const loader = document.getElementById('craft_loader');

    async function loadWasmBytes() {
      const cacheName = 'aihub-craft-v1';
      const url = new URL('./${wasmGzFile}', import.meta.url).href;
      let res = null;
      try {
        const cache = await caches.open(cacheName);
        res = await cache.match(url);
        if (res && sub) sub.textContent = 'Starting ${title} from local cache…';
      } catch {}

      if (!res) {
        const fetched = await fetch(url);
        if (!fetched.ok) throw new Error('Failed to download ${title} engine (' + fetched.status + ')');
        const total = Number(fetched.headers.get('content-length') || ${wasmGzBytes});
        if (fetched.body && total > 0) {
          const reader = fetched.body.getReader();
          const chunks = [];
          let received = 0;
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            chunks.push(value);
            received += value.byteLength;
            const pct = Math.min(95, Math.round((received / total) * 100));
            if (fill) fill.style.width = pct + '%';
            if (sub) sub.textContent = 'Downloading ${title} locally… ' + pct + '%';
          }
          const blob = new Blob(chunks, { type: 'application/gzip' });
          res = new Response(blob);
          try {
            const cache = await caches.open(cacheName);
            await cache.put(url, new Response(blob));
          } catch {}
        } else {
          res = fetched;
        }
      }

      if (fill) fill.style.width = '98%';
      if (sub) sub.textContent = 'Compiling WebAssembly locally…';

      if (typeof DecompressionStream === 'function' && res.body) {
        const decompressed = res.body.pipeThrough(new DecompressionStream('gzip'));
        const wasmResponse = new Response(decompressed, { headers: { 'Content-Type': 'application/wasm' } });
        return wasmResponse;
      }
      throw new Error('Your browser does not support WebAssembly gzip decompression (requires Chrome 80+, Safari 16.4+, Firefox 113+).');
    }

    try {
      const wasmResponse = await loadWasmBytes();
      const wasm = await init({ module_or_path: wasmResponse });
      window.wasmBindings = bindings;
      dispatchEvent(new CustomEvent('TrunkApplicationStarted', { detail: { wasm } }));
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: '${id}:loaded' }, window.location.origin);
      }
      if (fill) fill.style.width = '100%';
      setTimeout(() => { if (loader) loader.classList.add('done'); }, 300);
      setTimeout(() => { if (loader) loader.remove(); }, 700);
    } catch (err) {
      if (sub) sub.textContent = err instanceof Error ? err.message : String(err);
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: '${id}:failed', error: String(err) }, window.location.origin);
      }
      console.error('[${id}] boot failed:', err);
    }
  </script>
</body>
</html>
`
}

async function prepareApp(app) {
  const outDir = path.join(OUT_ROOT, app.id)
  const stamp = `${STAMP_VERSION}-${app.id}-${app.version}-${app.sha256}`
  try {
    if ((await readFile(path.join(outDir, 'prepared.txt'), 'utf8')) === stamp) {
      console.log(`${app.title} ${app.version} assets are ready.`)
      return
    }
  } catch {}

  await mkdir(CACHE_DIR, { recursive: true })
  const archive = path.join(CACHE_DIR, app.zipName)
  let valid = false
  try {
    valid = (await digest(archive)) === app.sha256
  } catch {}

  if (!valid) {
    console.log(`Downloading ${app.title} v${app.version} WASM bundle (first build only)…`)
    const res = await fetch(app.url, { signal: AbortSignal.timeout(240000) })
    if (!res.ok || !res.body) throw new Error(`${app.title} download failed: HTTP ${res.status}`)
    await pipeline(Readable.fromWeb(res.body), createWriteStream(archive))
    const actual = await digest(archive)
    if (actual !== app.sha256) {
      await rm(archive, { force: true })
      throw new Error(`${app.title} archive SHA-256 mismatch (got ${actual}).`)
    }
  }

  const stage = path.join(CACHE_DIR, `unpack-${app.id}`)
  await rm(stage, { recursive: true, force: true })
  await mkdir(stage, { recursive: true })
  execFileSync('unzip', ['-q', '-o', archive, '-d', stage])

  const entries = await readdir(stage)
  const inner = entries.length === 1 ? path.join(stage, entries[0]) : stage

  await rm(outDir, { recursive: true, force: true })
  await mkdir(outDir, { recursive: true })
  await cp(inner, outDir, { recursive: true })

  const outFiles = await readdir(outDir)
  const jsFile = outFiles.find((f) => f.startsWith(`${app.id}-web-`) && f.endsWith('.js'))
  const wasmFile = outFiles.find((f) => f.startsWith(`${app.id}-web-`) && f.endsWith('_bg.wasm'))
  if (!jsFile || !wasmFile) {
    throw new Error(`Unexpected ${app.title} bundle structure: missing js/wasm files.`)
  }

  // Compress the >100 MB raw WASM into a <48 MB .wasm.gz so static hosting stays fast and within limits.
  const wasmSrc = path.join(outDir, wasmFile)
  const wasmGzFile = `${wasmFile}.gz`
  const wasmGzDest = path.join(outDir, wasmGzFile)
  await gzipFile(wasmSrc, wasmGzDest)
  await rm(wasmSrc, { force: true })

  const gzStat = await stat(wasmGzDest)
  const origHtml = await readFile(path.join(outDir, 'index.html'), 'utf8')
  const metaMatches = origHtml.match(/<meta\s+name="pdfcraft-ocr-worker"[^>]*>/gi) || []
  const extraHead = metaMatches.join('\n  ')

  const loaderHtml = buildLoaderHtml({
    id: app.id,
    title: app.title,
    jsFile,
    wasmGzFile,
    wasmGzBytes: gzStat.size,
    canvasId: app.canvasId,
    bgLight: app.bgLight,
    bgDark: app.bgDark,
    extraHead,
  })
  await writeFile(path.join(outDir, 'index.html'), loaderHtml, 'utf8')
  await writeFile(path.join(outDir, 'prepared.txt'), stamp, 'utf8')
  await rm(stage, { recursive: true, force: true })
  console.log(
    `Prepared ${app.title} ${app.version} (${(gzStat.size / (1024 * 1024)).toFixed(1)} MB compressed WASM).`,
  )
}

for (const app of APPS) {
  await prepareApp(app)
}
