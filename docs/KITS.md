# Kits

Kits adds 566 browser tools at `/kits`, using AIHubTools' existing fonts, orange accent and Liquid Glass surfaces in a dedicated application layout. The inventory includes Meeting Studio and [17 online Social Media Tools](MONID.md) alongside the 548 unique tool routes observed across Jellykit's public categories. Tool names describe their function; processors, UI and copy are implemented in this repository. No Jellykit source code, branding or hosted tool embeds are used.

## Routes and modules

- `/kits`: search, category navigation, favorites and recently opened tools.
- `/kits/[category]`: a category's tools, with the same filtering interface.
- `/kits/[category]/[slug]`: a tool's workspace, metadata and related tools.
- `lib/kits/inventory.json`: unique names, slugs and primary categories.
- `lib/kits/catalog.ts`: engine assignments and shared form definitions.
- `lib/kits/workspace-config.ts`: tool-specific settings, file types and visible capability notes.
- `lib/kits/engines/`: text, developer, data, calculation, security, image, PDF, files, design, documents and media processors.
- `components/kits/`: directory, shared workspace, PDF preview, clocks and recorders.

Kits is independent of the external resource seeds. No database migration, API key or account is needed to run a tool. Upvotes and bookmarks use the site's existing signed-in account interactions. All tool pages have canonical URLs and are listed in the sitemap. Unknown categories and mismatched tool/category combinations render Next.js' not-found page with `noindex`; a streamed response can still have HTTP status 200.

## Application layout

All 566 tool routes use `KitsShell` and `KitToolFrame`. Kits keeps the site's primary navbar above a workspace with rounded collapsible navigation, a compact tool header, action bar and status bar. The shell measures the navbar height so editors fit the remaining viewport on desktop and mobile. The public footer appears below the directory on `/kits`. Promotions and the floating chat widget stay hidden on Kits routes. The dashboard and sponsor announcement remain inside this shell.

The sidebar contains the All kits collection and tool categories/shortcuts: featured tools, the current tool when different, and a link to the full category. Search finds any of the 566 tools. On mobile the sidebar becomes a dismissible drawer; desktop collapse state survives tool navigation. Upvote, bookmark and related-tool controls are available in the tool header. Main-site navigation stays in the navbar; Favorites and Recent are collection filters rather than duplicate sidebar links.

The All kits and category introductions reuse the AI Tools `ListingHeader`; category headers retain their existing vector icons. Collection/input choices reuse `ChipFilter`, and category sorting uses the same `Dropdown` as AI Tools. A shared `KitCard` applies the AI Tools card spacing, typography and action placement across the directory, categories, dashboard picks and profile. Cards have no category/pricing badge row. Featured cards keep their original `KitPreview` vector artwork without repeating the category icon beside the title. Kit cards show actual account upvotes rather than synthetic ratings. Dashboard sections and sponsor placement remain in place.

Clicking a category opens `KitCategoryPage`: category introduction, three featured workspaces, curated popular shortcuts and the full collection. The collection supports text search, input filters and recommended/popular/recent/alphabetical ordering. Featured and popular selections are editorial choices; recently used ordering reads local history. The arrow beside a sidebar category expands or collapses its shortcuts without leaving the current tool.

Category and All kits collections show 12 tools per page through `KitPagination`. Page links preserve the current query and filters, support browser back/forward navigation, and scroll the Kits work area back to the collection controls. Changing a filter or search resets to page one. Category sort/input choices are included in the URL so a reopened page keeps its selection; invalid or out-of-range page numbers safely display a valid page. The directory uses numbered pages instead of a growing Show more list.

`lib/kits/workbench.ts` assigns each registered tool to a workspace family. File/image/PDF tools use a canvas with settings on the right; text/code/data tools use an extended editor with input/output/split views; calculators use a values area and results inspector; generators use an output stage with settings; business documents have an editable line-item table. Studio tools group their controls into a narrow editing rail. Existing processors and their capability limits are retained.

Open, Process/Format/Generate/Calculate, Reset, Copy and Export operate on the active workspace. Tool outputs render in the work area rather than a separate page card. Images and PDFs can be viewed immediately after opening. Small text files (up to 2 MB) open into the editor; larger files can still be processed from the selected file. Manual text changes take precedence over the original file.

34 deterministic tools update their results automatically after a short typing pause. Text editors start in split view and retain input focus while their worker processes the latest content. New edits cancel prior work; obsolete results and errors cannot replace the current preview. Copy/export stay disabled while a preview is pending. Selected files and combined text above 500,000 characters use the explicit process action instead. The allowlist in `lib/kits/live-preview.ts` excludes network requests, key/password generation, recordings and media transformations.

Sentence, paragraph and line counters expose their detailed statistics, including Unicode-aware line lengths and sentence segmentation. Sentence readability is labeled as an English Flesch estimate using approximate syllable counts; unsupported input has no readability score. The formula follows [Microsoft's readability documentation](https://support.microsoft.com/en-us/word/get-your-document-s-readability-and-level-statistics-in-microsoft-word). Markdown link extraction uses the Markdown parser to include images and reference definitions while excluding fenced code. Palette harmonies/scales, layered/3D text shadows, neumorphic surfaces, button variants with hover/focus states and system-font pairing expose their relevant options with live previews.

The following tools now use dedicated editors loaded only when selected:

- PDF Editor, PDF Studio, Annotate PDF, Sign PDF, PDF Organizer, PDF Merge, PDF Reorder and PDF Redact share `PdfEditorWorkbench`. It provides object selection, text and visual text replacement, drawings, shapes, highlights, images, signatures, native comments and links, editable PDF forms, undo/redo and a page rail for reordering, inserting, duplicating, deleting, cropping and rotating pages. Search spans the document. Multiple PDFs can be merged, and individual pages can be exported. Metadata, headers, footers, page numbering, watermarks, borders and margins are available at export. `lib/kits/pdf-editor.ts` owns the document model and PDF generation.
- Photo Editor and Screenshot Studio share `ImageEditorWorkbench`. Images, text, shapes, arrows and freehand drawings remain separate layers until export. Layers can be moved, resized, rotated, reordered, hidden or locked. Canvas crop/resize/rotate/flip, image adjustments, filters, screenshot frames, backgrounds, padding, shadows and PNG/JPEG/WebP export use `lib/kits/image-editor.ts`.
- CSV Studio uses an editable table with filtering, numeric/text sorting, column visibility, pagination, cleanup, split/merge/fill operations, profiles, charts and CSV/TSV/JSON/SQL export. JSON Studio and JSON Viewer have source, tree and split views with editable values, validation, key sorting, JSONPath and conversions. Data parsing and operations run through `data-studio-worker.ts`, with a 45-second timeout. CSV limits are 32 MB, 100,000 data rows and 250 columns; the viewport shows 100 rows per page.

These implementations close specific functional gaps; they do not certify complete parity with Jellykit. See [the per-tool parity ledger](KITS_PARITY.md) for all 548 entries and outstanding verification.

- PDF Viewer, Presentation, Screenshot and Compare share a local PDF.js workspace. Comparison supports side by side, overlay, blink and difference views. A JSON report includes per-page pixel scores. The screenshot tool rerenders a chosen region at the requested resolution.
- The image workspace provides crop handles, compression previews, format and quality controls, batch operations, interactive comparison and platform image guides. ZIP browsing reads the directory before extracting only the selected files.
- Business tools render ten document types with their own fields and financial rules. Audio tools include measured peak normalization, pitch detection, waveform choices and controllable recorder formats.

The LaTeX Kit converts selectable PDF text to an editable LaTeX article by default. Original layout keeps each PDF page as a background with positioned edits. The editor also imports existing LaTeX projects and compiles with pdfLaTeX or XeLaTeX. See [LaTeX architecture, runtime downloads and limits](LATEX.md).

[Meeting Studio](MEETING_STUDIO.md) is a native Media workspace. It records and transcribes locally. Signed-in users can opt into NVIDIA analysis of transcript text for a single request.

## Processing and storage

Text, code, data, security and calculation operations run in a dedicated worker with a 45-second timeout. Regular-expression execution can therefore be cancelled without locking the page. Image tools use Canvas. PDF editing and encryption use pdf-lib and LibPDF; PDF.js renders previews and extracts text. Media transformations use a dedicated single-thread FFmpeg worker, terminated after each operation. Recording uses browser permission prompts and MediaRecorder.

Selected files and typed content remain in component memory, except Meeting Studio history, LaTeX projects and the PDF editor's optional recovery copy. LaTeX explicitly saves drafts and assets in browser IndexedDB. PDF recovery is off by default; enabling it saves the current PDF and edits in its separate local IndexedDB store, and disabling it clears that recovery copy. Resetting or leaving the shared workspace releases result object URLs and aborts pending work. The last 24 opened tool slugs are saved to localStorage. Other file contents, passwords, encryption keys and request bodies are not persisted. Existing site analytics still record page visits.

Kit reactions use namespaced `kit:<slug>` identifiers in the existing AppProvider user delta. They appear in the profile's Upvoted and Bookmarked tabs and the signed-in user's Favorites filter. Like the site's other catalogue reactions, persistence is currently per browser; there is no new server-side or cross-device reaction service. Existing anonymous Kit favorites are imported into the active account once, filtering removed tools and deduplicating IDs. A queued guest bookmark cannot undo an import during sign-in. Reaction counts derive from the user records in the current browser rather than fabricated totals.

The HTTP client is intentionally an outbound network tool. Its workspace identifies the destination, requires an explicit Send request action, omits credentials and referrers, respects CORS, and limits displayed responses to 2 MB. HTML/CSS/JavaScript previews use sandboxed iframes with a separate CSP that prevents network access and access to the parent page.

Uploads are limited to 100 files and 128 MB combined. Image outputs are limited to 8192 px per dimension and 24 megapixels. ZIP extraction is limited to 128 MB expanded, 64 MB per entry and 2,000 entries. The general recorders stop after five minutes. Meeting Studio stops at one hour or 48 MB. Media operations have a three-minute engine timeout; the workspace has a four-minute cancellation timer. These are browser memory limits, not server upload limits.

## Runtime assets

`pnpm dev` and `pnpm build` run `scripts/prepare-kits-assets.mjs`. It copies the pinned PDF worker, character maps, standard fonts and FFmpeg assets from installed packages into `public/kits-assets/`. Generated assets are ignored by Git and rebuilt in CI/Vercel. Media assets are approximately 32 MB and load only when a media transformation runs.

Only `/kits` and the local runtime assets receive WebAssembly CSP permission. Camera and microphone permissions are enabled only under `/kits`; other routes retain their restrictions. Optional LibPDF cloud-signing adapters are excluded from the bundle because Kits never uses cloud keys or signing services.

## Capability boundaries

The registry covers all 566 tools, with shared implementations for related operations. It does not claim every advanced feature or interface of another website. Important boundaries are shown directly in the relevant workspace:

- Word, HTML, Markdown and plain text open a print preview. Use the browser’s **Print / Save PDF** dialog. Word conversion preserves semantic headings, tables, embedded pictures and explicit page breaks, with pagination determined by the browser. PowerPoint exports one PDF page per slide and positions supported slide elements. Office fonts, complex effects, charts and SmartArt may differ.
- The LaTeX document workspace supports pdfLaTeX/XeLaTeX within its available packages, browser memory and download limits.
- PDF signatures are visual signatures, not certificate-based digital signatures.
- Editing existing PDF text is visual replacement, not paragraph reflow. Original text remains underneath unless redaction is used. Fonts are the PDF built-ins Helvetica, Times and Courier. Filled forms export as static appearances; XFA forms are unsupported.
- If a document contains redactions, the editor rasterizes every exported page into a new PDF, removing original text, forms, annotations and shared resources. This makes all exported pages non-selectable and can increase file size. The editor explains this before export.
- PDF compression offers lossless rewriting and image-based export. Image mode flattens text, forms and links. The original is kept by default when the output grows.
- PDF redaction rebuilds rasterized pages after masking content. Blank-page detection is heuristic; outputs should be reviewed.
- Solid-background removal is color-based. Color-vision simulation is an approximation.
- Audio conversion exports WAV with configurable sample rate and 16/24/32-bit PCM. Video speed changes preserve an available audio track with matching duration and pitch; silent input remains silent. Audio Speed changes pitch, while Audio Tempo preserves it. Browser codec and recording support vary.
- The JSON schema action infers a draft from sample data; it does not validate a document against an arbitrary supplied schema. JSONPath expression evaluation is disabled. CSV spreadsheet formula protection is enabled by default and can be turned off to export values unchanged; duplicate headers must be renamed before JSON/SQL export to prevent data loss.
- Font pairing previews system fonts. Salary calculations use a user-entered flat deduction rate, rather than jurisdiction-specific tax rules.

PDF encryption uses AES-256. Password-encrypted text/files use AES-256-GCM with a fresh salt and IV and PBKDF2-SHA-256 at 310,000 iterations. The encrypted file format is versioned and authenticates its metadata. Incorrect PDF passwords are explicitly rejected before removing protection.

## Verification and extension

Run `pnpm test:meeting`, `pnpm test:kits`, `pnpm test:kits-editors`, `pnpm test:kits-parity`, `pnpm test:kits-features`, `pnpm test:kits-live`, `pnpm test:kits-workspace`, `pnpm test:kits-profile`, `pnpm test:kits-media`, `pnpm lint`, `pnpm typecheck` and `pnpm build`. The Kits suite checks every registry mapping, many processor outputs, injection-sensitive paths, encryption and password failure cases, ZIP handling, PDF page operations and generated documents/audio. The editor suite exercises PDF export/forms/redaction, image composition geometry/history and CSV/JSON operations, including a 10,000-row workflow. The parity regression suite checks unit conversions, control-dependent options, identifiers, hashing, CSS outputs and real WebAssembly media transformations. The profile suite exercises the real AppProvider and shared buttons with synthetic local users, covering auth gating, queued actions, migration, account isolation and reload persistence. The media suite runs 35 operations against the actual pinned WebAssembly engine with generated fixtures. Browser checks are additionally required for rendering, workers, the Web Audio spectrogram, recording permissions and responsive layout.

`pnpm test:kits-expanded` checks the added image, PDF, office, data, file, audio and developer operations. `pnpm test:kits-components` exercises workspace controls and cleanup with synthetic browser APIs. `pnpm test:kits-pdf-render` verifies comparison pixels and exports including secure redaction. The suites use Poppler, Python 3 and OpenSSH for independent checks of selected outputs.

To add a tool, add its inventory entry, assign its engine, implement the operation, configure only its relevant fields, and add meaningful regression coverage. Do not add empty tool pages, remote Jellykit redirects or counters for unimplemented operations.

## Third-party engines

Dependencies retain their own licenses. In particular, `@ffmpeg/ffmpeg` is MIT and the separate, unmodified `@ffmpeg/core` 0.12.10 binary is GPL-2.0-or-later. Upstream source and build instructions are available in [ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm); [FFmpeg](https://ffmpeg.org/) and its enabled codecs retain their respective notices. The media workspace links to the upstream license and source information. LibPDF is MIT, with Apache-2.0-derived fontbox code; pdf-lib is MIT; PDF.js is Apache-2.0. Other dependencies' package license files are authoritative.
