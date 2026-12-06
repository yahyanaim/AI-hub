# LaTeX in the AI Career Advisor

The Career Advisor composer includes a LaTeX button. The editor opens beside the chat on desktop and as a full-screen workspace on mobile. `/chat?tool=latex` opens it directly. Local editing and PDF compilation work without an account; AI assistance uses the existing authenticated `/api/chat` endpoint. Surfaces, controls, typography and colors reuse AIHubTools' Liquid Glass styles.

## Workspace and files

- CodeMirror 6 provides syntax highlighting, autocomplete, search, history, line numbers and Cmd/Ctrl+S to compile.
- Projects contain editable `.tex`, `.bib`, `.sty`, `.cls` and other text files, plus image/font/PDF assets. Users choose the main `.tex` file.
- Import accepts standalone files or ZIP projects, including nested folders. Export downloads the current source, project ZIP, or last successful PDF.
- Article, CV and Arabic templates are included. Arabic uses XeLaTeX, polyglossia, bidi and a locally supplied Amiri font. XeTeX's ActualText output is enabled for compatible PDF readers.
- Drafts and assets are saved in IndexedDB, namespaced by account handle or guest. They are not added to chat history or uploaded to application storage. Signing in does not migrate guest projects. Removing browser data discards local projects; export a ZIP for a portable backup.

## Compilation and build assets

`lib/latex/compiler.ts` starts a dedicated classic worker only when Compile is pressed. It exchanges project files and results with the independent BusyTeX program using `postMessage`; the TeXlyre SDK is not bundled into the application. `lib/latex/worker.js` supplies the combined package index before forwarding compilation to the unmodified upstream worker. Sources, assets and generated PDFs stay in the worker. Shell escape is disabled and no remote package endpoint is configured.

`scripts/prepare-latex-assets.mjs` runs before development and production builds:

1. Download the official TeXlyre BusyTeX **assets-v1.4.1** archive (about 522 MB), caching it in `.next/cache/latex/`.
2. Verify SHA-256 **`4f63731fe4ec9238d877846074ab424350add6f6e956944def389e6752d2c78b`** before extracting known files.
3. Keep the upstream basic LZ4 package and generate a gzip supplement with the missing recommended files, zref from the extra package, and the bundled unmodified bidi 26.01.08 TDS archive. Basic and recommended are not supersets of one another.
4. Generate their combined `ls-R` index so kpathsea discovers the additional files. Serve assets from **`/latex-assets/1.4.1-aihub.2/`**. Generated files are ignored by Git; individual static files stay below 100 MB.

For an offline build, set `LATEX_ASSET_ARCHIVE` to a local copy of that exact archive; it undergoes the same hash check. Runtime/package changes must use a new asset directory in both the preparation script and adapter, and a new Cache Storage version, to avoid mixed immutable assets.

The first browser compilation downloads roughly **220 MB** of runtime and packages. Opening chat or the editor does not download TeX. Basic data uses the upstream IndexedDB cache; the supplement uses versioned Cache Storage; remaining assets use HTTP caching. Later compilation benefits from retained caches. Offline operation depends on the browser retaining all assets and sufficient storage. Modern WebAssembly, workers, IndexedDB and DecompressionStream support are required.

pdfLaTeX and XeLaTeX support automatic reruns and BibTeX detection. Compilation can be cancelled and has a three-minute total limit. The worker terminates after completion, cancellation, failure or closing the editor. PDF.js displays the last successful PDF and marks it stale after project changes.

Only `/chat` and `/latex-assets/*` gain `wasm-unsafe-eval` CSP permission. Runtime requests stay on the same origin; no global COOP/COEP changes or third-party runtime origins are required.

## AI edits

The editor submits `mode: "latex"`, the user's instruction and either selected source or the current file to `/api/chat`. Project images, other files, CV attachments and prior chat history do not accompany that request. Existing account checks, administrator locks, bot checks, rate limits, execution budgets, streaming, output guards and assistant signatures remain in use.

The server chooses a fixed LaTeX prompt. Source is placed in an untrusted context block; the browser cannot supply a system prompt. A complete fenced response becomes a proposal shown beside the original source. Nothing is applied automatically. Applying requires the original file to remain unchanged and the result to meet size limits. Users can discard or undo an accepted edit. Local editing and compilation consume no AI requests.

## Limits

- 100 files and 32 MB expanded project size; 512 KB per editable source file.
- ZIP imports reject unsafe paths and oversized expanded archives. Duplicate project paths are rejected.
- AI context: 14,000 source characters; UI instruction: 2,000 characters. Select a smaller fragment for larger files.
- Packages, browser memory, cache capacity and device speed constrain compilation. This is not a complete desktop TeX installation. Uploaded `.sty`, `.cls`, fonts and other assets can extend a project.
- BibTeX is supported; Biber, shell escape and external programs are not configured. Use compatible bibliography settings or supply a prebuilt `.bbl`.
- Text extraction and RTL copy/paste behavior vary between PDF readers. Review exported documents in the reader or downstream service you intend to use.
- The LaTeX Kit embeds this document editor with a separate `kits-local` draft namespace; the chat AI form is hidden in Kits. The Career Advisor retains AI editing and its existing layout.

Source and license links: `/licenses/latex-engine.txt`, with the AGPL and Amiri OFL texts alongside it. Original bidi source, documentation and license: `/latex-source/bidi-26.01.08.tds.zip`.

## Validation

`pnpm test:latex` covers archives, unsafe paths, Unicode/binary round trips, limits, diagnostics, safe AI edits, worker cancellation/deadlines, and build-time LZ4 decoding. `pnpm test:chat-stream` exercises the actual route with a mocked provider, including prompt isolation and invalid-request budget release.

Browser checks cover real Arabic and French compilation, nested includes, an image, BibTeX references, PDF/ZIP downloads, a deliberate error with line navigation, cancellation followed by recompilation, restoration after reload and a 390 px mobile workspace. Live AI-provider calls require a signed-in account; route integration tests use a mocked provider.
