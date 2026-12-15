# LaTeX Editor in Kits

Open the [LaTeX Editor](/kits/text/latex-editor) to convert a PDF, edit LaTeX projects or compile a PDF locally. The workspace uses the site’s Liquid Glass controls and works without an account.

## Workspace and files

- CodeMirror 6 provides syntax highlighting, autocomplete, search, history, line numbers and Cmd/Ctrl+S to compile.
- Projects contain editable `.tex`, `.bib`, `.sty`, `.cls` and other text files, plus image/font/PDF assets. Users choose the main `.tex` file.
- Import accepts standalone files or ZIP projects, including nested folders. Export downloads the current source, project ZIP, or a PDF compiled from the current revision.
- Article, CV and Arabic templates are included. Arabic uses XeLaTeX, polyglossia, bidi and a locally supplied Amiri font. XeTeX's ActualText output is enabled for compatible PDF readers.
- Drafts and assets are saved in IndexedDB. Existing Career Advisor drafts appear in the Kits project picker under their original account or guest storage scope. New drafts use the Kits storage scope. Removing browser data discards local projects; export a ZIP for a portable backup.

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

The Kits and TeX asset routes allow WebAssembly through their scoped CSP. Runtime requests stay on the same origin; no global COOP/COEP changes or third-party runtime origins are required.

## PDF to LaTeX

Choose **Upload PDF**. The default **LaTeX document** mode generates editable code in `main.tex`. Review the code, choose **Compile** and then **Download PDF**. The **.tex** button saves the source and **ZIP** includes any companion files. Single-PDF project imports also use the selected mode. Saved projects keep their source. Upload the original PDF again to change the conversion mode.

- **LaTeX document** uses the article class. The importer estimates titles, headings, paragraphs, lists and emphasis from selectable text. Eligible separate pictures become PNGs with `\includegraphics` (up to 32 pictures and 12 MB per project). Text-only documents can be standalone source files. Review reading order, tables, complex graphics and equations. Image-only pages are embedded and require OCR to become editable.

- **Original layout** keeps the page sizes, artwork and unchanged text. Edit the second argument of a single-line `\PDFText` entry in `main.tex`. Compile and ZIP export prepare the same local copy of the project. Compatible replacements reuse the PDF’s own font codes, color, size and text transformation. Text can grow into clear space to its right. If space is tight the editor narrows the text horizontally and reports this in the workspace.

### How layout edits work

The earlier converter covered each edited run with a rectangle of one sampled color and drew an approximate TeX font on top. This could hide artwork and leave two copies of a name in extracted text. Longer edits shrank vertically. In XeLaTeX, loading just the regular font file also lost bold and italic styles.

The editor now matches the page, baseline, original text, font and occurrence against the PDF.js text layer and checks character codes against the PDF content stream. It replaces compatible text operands in a temporary PDF and compensates the text advance to keep the next field in place. The corresponding layout references are updated in that same snapshot so TeX does not draw the replacement twice. The draft keeps its original asset for undo and subsequent edits. The exported ZIP includes the prepared PDF under the original filename. Reopen the project in AIHubTools to apply this processing to further edits. An external TeX compiler alone uses the overlay macros for new changes.

The editor reports fallback edits separately. Missing glyphs in subset fonts, complex scripts, TeX commands and ambiguous text runs can require TeX typesetting. Where the original run can be isolated, it is cleared before the replacement is drawn. Otherwise the original overlay remains and text may still be extractable. **Never use this feature for redaction.** For longer rewrites choose LaTeX document.

## Limits

- PDF conversion supports unlocked PDFs up to 32 MB and 200 pages.
- 100 files and 32 MB expanded project size; 512 KB per editable source file.
- ZIP imports reject unsafe paths and oversized expanded archives. Duplicate project paths are rejected.
- Packages, browser memory, cache capacity and device speed constrain compilation. This is not a complete desktop TeX installation. Uploaded `.sty`, `.cls`, fonts and other assets can extend a project.
- BibTeX is supported; Biber, shell escape and external programs are not configured. Use compatible bibliography settings or supply a prebuilt `.bbl`.
- Text extraction and RTL copy/paste behavior vary between PDF readers. Review exported documents in the reader or downstream service you intend to use.

Source and license links: `/licenses/latex-engine.txt`, with the AGPL and Amiri OFL texts alongside it. Original bidi source, documentation and license: `/latex-source/bidi-26.01.08.tds.zip`.

## Validation

`node --import tsx scripts/kits-pdf-parity-tests.ts` compares rendered pixels against a separately generated reference after ZIP export. It covers repeated labels, rotated pages, colored banners, TeX overlays, escaped characters and two fields sharing one PDF text instruction.

`pnpm test:latex` covers archives, unsafe paths, Unicode/binary round trips, limits, diagnostics, worker cancellation/deadlines, and build-time LZ4 decoding. `pnpm test:chat-stream` exercises the actual route with a mocked provider, including rejection of retired LaTeX requests before using AI quota.
