import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'
import path from 'node:path'

const RELEASE_BASE = 'https://github.com/yahyanaim/AI-hub/releases/download/craft-aihub-v1'

const APPS = [
  {
    id: 'wordcraft',
    title: 'WordCraft',
    version: '0.21.0-aihub1',
    zipName: 'wordcraft-web-0.21.0-aihub1.zip',
    sha256: 'f86b8d1cbadcdb8927e610a42a618b361bf5e3a8fb4d2b4d71e09fc5dfa36e44',
    url: `${RELEASE_BASE}/wordcraft-web-0.21.0-aihub1.zip`,
    canvasId: 'wordcraft_canvas',
    bgLight: '#f6f7fb',
    bgDark: '#13141a',
  },
  {
    id: 'pdfcraft',
    title: 'PdfCraft',
    version: '0.23.1-aihub3',
    zipName: 'pdfcraft-web-0.23.1-aihub3.zip',
    sha256: '5d71d01534435cd657fced9aeb6bf6eafff8b796668d13d60076c23cfc2edacd',
    url: `${RELEASE_BASE}/pdfcraft-web-0.23.1-aihub3.zip`,
    canvasId: 'pdfcraft',
    bgLight: '#f6f7fb',
    bgDark: '#13141a',
  },
  {
    id: 'gridcraft',
    title: 'GridCraft',
    version: '0.20.0-aihub1',
    zipName: 'gridcraft-web-0.20.0-aihub1.zip',
    sha256: 'b3545064c0af8aaf9698fa1db044b6f1cfaf2c8a430904ccc41155ae8f481919',
    url: `${RELEASE_BASE}/gridcraft-web-0.20.0-aihub1.zip`,
    canvasId: 'gridcraft_canvas',
    bgLight: '#f6f7fb',
    bgDark: '#13141a',
  },
  {
    id: 'deckcraft',
    title: 'DeckCraft',
    version: '0.20.0-aihub1',
    zipName: 'deckcraft-web-0.20.0-aihub1.zip',
    sha256: '41bb0a38c3475ff156bdee9d8a9f361a7f9fc7e884f1f4571cc09cc7fbf3b824',
    url: `${RELEASE_BASE}/deckcraft-web-0.20.0-aihub1.zip`,
    canvasId: 'deckcraft_canvas',
    bgLight: '#f6f7fb',
    bgDark: '#13141a',
  },
  {
    id: 'figcraft',
    title: 'FigCraft',
    version: '0.21.0-aihub1',
    zipName: 'figcraft-web-0.21.0-aihub1.zip',
    sha256: '21bb30083791dff94f9e3e84d79430d3e73b2bf981407d19c87a4b6660025fe7',
    url: `${RELEASE_BASE}/figcraft-web-0.21.0-aihub1.zip`,
    canvasId: 'figcraft_canvas',
    bgLight: '#f6f7fb',
    bgDark: '#13141a',
  },
]

const CACHE_DIR = path.resolve('.next/cache/craft')
const OUT_ROOT = path.resolve('public/craft-assets')
const STAMP_VERSION = 'aihub-craft-v3-liquid-glass'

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
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: ${bgLight}; font-family: Inter, system-ui, -apple-system, sans-serif; }
    @media (prefers-color-scheme: dark) { html, body { background: ${bgDark}; color: #f4f4f6; } }
    canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; outline: none; }
    #craft_loader {
      position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
      z-index: 10; pointer-events: none; transition: opacity 0.28s ease;
      background:
        radial-gradient(circle at 22% 18%, rgba(255, 107, 0, 0.08), transparent 44%),
        radial-gradient(circle at 78% 82%, rgba(255, 171, 50, 0.08), transparent 46%),
        ${bgLight};
    }
    #craft_loader.done { opacity: 0; }
    .loader-card {
      display: flex; flex-direction: column; align-items: center; gap: 12px;
      padding: 26px 32px; border-radius: 20px;
      background: linear-gradient(145deg, rgba(255,255,255,0.86) 0%, rgba(255,255,255,0.62) 100%);
      border: 1px solid rgba(15, 23, 42, 0.09);
      box-shadow: 0 20px 44px -22px rgba(15, 23, 42, 0.18), inset 0 1.5px 0 rgba(255,255,255,0.96);
      backdrop-filter: blur(22px) saturate(190%);
      -webkit-backdrop-filter: blur(22px) saturate(190%);
    }
    .loader-title { font-size: 15px; font-weight: 700; letter-spacing: -0.02em; color: #18181b; }
    .loader-sub { font-size: 12px; color: #525866; }
    .loader-bar { width: 240px; height: 7px; border-radius: 999px; background: rgba(255, 107, 0, 0.14); overflow: hidden; }
    .loader-fill { width: 10%; height: 100%; border-radius: 999px; background: linear-gradient(90deg, #ffab32, #ff6b00, #d95400); transition: width 0.15s ease; }
    @media (prefers-color-scheme: dark) {
      #craft_loader {
        background:
          radial-gradient(circle at 22% 18%, rgba(255, 121, 0, 0.12), transparent 44%),
          ${bgDark};
      }
      .loader-card {
        background: linear-gradient(145deg, rgba(30,33,44,0.88) 0%, rgba(22,24,32,0.72) 100%);
        border-color: rgba(255,255,255,0.12);
        box-shadow: 0 24px 48px -20px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.12);
      }
      .loader-title { color: #f4f4f6; }
      .loader-sub { color: #a4a8b8; }
    }
  </style>
</head>
<body>
  <canvas id="${canvasId}"></canvas>
  <div id="craft_loader" role="status" aria-live="polite">
    <div class="loader-card">
      <svg width="36" height="36" viewBox="-1 -1 26 26" fill="none" aria-hidden="true">
        <defs><clipPath id="lg-glyph"><path d="M3 0h12l7 7v17H3zm12 1v7h6zM6 11v3h12v-3zM6 17v3h10v-3z" clip-rule="evenodd"/></clipPath></defs>
        <g clip-path="url(#lg-glyph)">
          <path d="M-1-1h26v26H-1z" fill="#FF7900"/>
          <path d="m-1-1 15 1-5 14z" fill="#FFD17A"/>
          <path d="m14 0 11 0-16 14z" fill="#FFAB32"/>
          <path d="m9 14 16-14v25z" fill="#ED5900"/>
          <path d="m-1 25 10-11 16 11z" fill="#BB3700"/>
        </g>
      </svg>
      <div class="loader-title">Opening ${title} · AIHubTools</div>
      <div class="loader-bar"><div id="craft_fill" class="loader-fill"></div></div>
      <div id="craft_sub" class="loader-sub">Loading local WebAssembly studio (${mb} MB once, cached offline)…</div>
    </div>
  </div>
  <script type="module">
    import init, * as bindings from './${jsFile}';
    const fill = document.getElementById('craft_fill');
    const sub = document.getElementById('craft_sub');
    const loader = document.getElementById('craft_loader');

    async function loadWasmBytes() {
      const cacheName = 'aihub-craft-v3';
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
      if (sub) sub.textContent = 'Starting Liquid Glass studio…';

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
    if (!res.ok || !res.body) {
      throw new Error(`${app.title} download failed: HTTP ${res.status} (${app.url})`)
    }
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

  // Compress raw WASM into .wasm.gz so static hosting stays fast and well under Vercel's 100 MB per-file cap.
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
