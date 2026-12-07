# Kits

Kits adds 548 browser tools at `/kits`, using AIHubTools' existing fonts, orange accent and Liquid Glass surfaces in a dedicated application layout. The inventory covers the 548 unique tool routes observed across Jellykit's public categories. Tool names describe their function; processors, UI and copy are implemented in this repository. No Jellykit source code, branding or hosted tool embeds are used.

## Routes and modules

- `/kits`: search, category navigation, favorites and recently opened tools.
- `/kits/[category]`: a category's tools, with the same filtering interface.
- `/kits/[category]/[slug]`: a tool's workspace, metadata and related tools.
- `lib/kits/inventory.json`: unique names, slugs and primary categories.
- `lib/kits/catalog.ts`: engine assignments and shared form definitions.
- `lib/kits/workspace-config.ts`: tool-specific settings, file types and visible capability notes.
- `lib/kits/engines/`: text, developer, data, calculation, security, image, PDF, files, design, documents and media processors.
- `components/kits/`: directory, shared workspace, PDF preview, clocks and recorders.

Kits is independent of the external resource seeds. No database migration, API key or account is needed to run a tool. Upvotes and bookmarks use the site's existing signed-in account interactions. All tool pages have canonical URLs and are listed in the sitemap. Unknown categories and mismatched tool/category combinations return 404.

## Application layout

All 548 tool routes use `KitsShell` and `KitToolFrame`. Kits keeps the site's primary navbar above a workspace with rounded collapsible navigation, a compact tool header, action bar and status bar. The shell measures the navbar height so editors fit the remaining viewport on desktop and mobile. Promotions, the public footer and the floating chat widget stay hidden on Kits routes. The dashboard and sponsor announcement remain inside this shell.

The sidebar contains the All kits collection and tool categories/shortcuts: featured tools, the current tool when different, and a link to the full category. Search finds any of the 548 tools. On mobile the sidebar becomes a dismissible drawer; desktop collapse state survives tool navigation. Upvote, bookmark and related-tool controls are available in the tool header. Main-site navigation stays in the navbar; Favorites and Recent are collection filters rather than duplicate sidebar links.

The All kits and category introductions reuse the AI Tools `ListingHeader`; category headers retain their existing vector icons. Collection/input choices reuse `ChipFilter`, and category sorting uses the same `Dropdown` as AI Tools. A shared `KitCard` applies the AI Tools card spacing, typography and action placement across the directory, categories, dashboard picks and profile. Cards have no category/pricing badge row. Featured cards keep their original `KitPreview` vector artwork without repeating the category icon beside the title. Kit cards show actual account upvotes rather than synthetic ratings. Dashboard sections and sponsor placement remain in place.

Clicking a category opens `KitCategoryPage`: category introduction, three featured workspaces, curated popular shortcuts and the full collection. The collection supports text search, input filters and recommended/popular/recent/alphabetical ordering. Featured and popular selections are editorial choices; recently used ordering reads local history. The arrow beside a sidebar category expands or collapses its shortcuts without leaving the current tool.

Category and All kits collections show 12 tools per page through `KitPagination`. Page links preserve the current query and filters, support browser back/forward navigation, and scroll the Kits work area back to the collection controls. Changing a filter or search resets to page one. Category sort/input choices are included in the URL so a reopened page keeps its selection; invalid or out-of-range page numbers safely display a valid page. The directory uses numbered pages instead of a growing Show more list.

`lib/kits/workbench.ts` assigns each registered tool to a workspace family. File/image/PDF tools use a canvas with settings on the right; text/code/data tools use an extended editor with input/output/split views; calculators use a values area and results inspector; generators use an output stage with settings; business documents have an editable line-item table. Studio tools group their controls into a narrow editing rail. Existing processors and their capability limits are retained.

Open, Process/Format/Generate/Calculate, Reset, Copy and Export operate on the active workspace. Tool outputs render in the work area rather than a separate page card. Images and PDFs can be viewed immediately after opening. Small text files (up to 2 MB) open into the editor; larger files can still be processed from the selected file. Manual text changes take precedence over the original file.

The LaTeX Kit reuses the complete local document editor from the Career Advisor in embedded mode. It hides the duplicate editor header and AI form; projects use the separate `kits-local` IndexedDB namespace. TeX engines load only on Compile. See [LaTeX architecture, runtime downloads and limits](LATEX.md).

## Processing and storage

Text, code, data, security and calculation operations run in a dedicated worker with a 45-second timeout. Regular-expression execution can therefore be cancelled without locking the page. Image tools use Canvas. PDF editing and encryption use pdf-lib and LibPDF; PDF.js renders previews and extracts text. Media transformations use a dedicated single-thread FFmpeg worker, terminated after each operation. Recording uses browser permission prompts and MediaRecorder.

Selected files and typed content remain in component memory, except LaTeX projects, which explicitly save drafts and assets in browser IndexedDB. Resetting or leaving the workspace releases result object URLs and aborts pending work. The last 24 opened tool slugs are saved to localStorage. File contents, passwords, encryption keys and request bodies are not persisted. Existing site analytics still record page visits.

Kit reactions use namespaced `kit:<slug>` identifiers in the existing AppProvider user delta. They appear in the profile's Upvoted and Bookmarked tabs and the signed-in user's Favorites filter. Like the site's other catalogue reactions, persistence is currently per browser; there is no new server-side or cross-device reaction service. Existing anonymous Kit favorites are imported into the active account once, filtering removed tools and deduplicating IDs. A queued guest bookmark cannot undo an import during sign-in. Reaction counts derive from the user records in the current browser rather than fabricated totals.

The HTTP client is intentionally an outbound network tool. Its workspace identifies the destination, requires an explicit Send request action, omits credentials and referrers, respects CORS, and limits displayed responses to 2 MB. HTML/CSS/JavaScript previews use sandboxed iframes with a separate CSP that prevents network access and access to the parent page.

Uploads are limited to 100 files and 128 MB combined. Image outputs are limited to 8192 px per dimension and 24 megapixels. ZIP extraction is limited to 128 MB expanded, 64 MB per entry and 2,000 entries. Recordings stop after five minutes. Media operations have a three-minute engine timeout; the workspace has a four-minute cancellation timer. These are browser memory limits, not server upload limits.

## Runtime assets

`pnpm dev` and `pnpm build` run `scripts/prepare-kits-assets.mjs`. It copies the pinned PDF worker, character maps, standard fonts and FFmpeg assets from installed packages into `public/kits-assets/`. Generated assets are ignored by Git and rebuilt in CI/Vercel. Media assets are approximately 32 MB and load only when a media transformation runs.

Only `/kits` and the local runtime assets receive WebAssembly CSP permission. Camera and microphone permissions are enabled only under `/kits`; other routes retain their restrictions. Optional LibPDF cloud-signing adapters are excluded from the bundle because Kits never uses cloud keys or signing services.

## Capability boundaries

The registry covers all 548 tools, with shared implementations for related operations. It does not claim every advanced feature or interface of another website. Important boundaries are shown directly in the relevant workspace:

- Word and PowerPoint conversions export text, without reproducing original layouts.
- HTML and Markdown to PDF simplify formatting. The LaTeX document workspace supports pdfLaTeX/XeLaTeX within its available packages, browser memory and download limits.
- PDF signatures are visual signatures, not certificate-based digital signatures.
- PDF compression rasterizes selected pages; text, forms and links are flattened, and some inputs grow larger.
- PDF redaction rebuilds rasterized pages after masking content. Blank-page detection is heuristic; outputs should be reviewed.
- Solid-background removal is color-based. Color-vision simulation is an approximation.
- Audio conversion exports WAV. Video speed changes remove the audio track. Browser codec and recording support vary.
- Font pairing previews system fonts. Salary calculations use a user-entered flat deduction rate, rather than jurisdiction-specific tax rules.

PDF encryption uses AES-256. Password-encrypted text/files use AES-256-GCM with a fresh salt and IV and PBKDF2-SHA-256 at 310,000 iterations. The encrypted file format is versioned and authenticates its metadata. Incorrect PDF passwords are explicitly rejected before removing protection.

## Verification and extension

Run `pnpm test:kits`, `pnpm test:kits-profile`, `pnpm test:kits-media`, `pnpm lint`, `pnpm typecheck` and `pnpm build`. The Kits suite checks every registry mapping, many processor outputs, injection-sensitive paths, encryption and password failure cases, ZIP handling, PDF page operations and generated documents/audio. The profile suite exercises the real AppProvider and shared buttons with synthetic local users, covering auth gating, queued actions, migration, account isolation and reload persistence. The media suite runs 35 operations against the actual pinned WebAssembly engine with generated fixtures. Browser checks are additionally required for rendering, workers, the Web Audio spectrogram, recording permissions and responsive layout.

To add a tool, add its inventory entry, assign its engine, implement the operation, configure only its relevant fields, and add meaningful regression coverage. Do not add empty tool pages, remote Jellykit redirects or counters for unimplemented operations.

## Third-party engines

Dependencies retain their own licenses. In particular, `@ffmpeg/ffmpeg` is MIT and the separate, unmodified `@ffmpeg/core` 0.12.10 binary is GPL-2.0-or-later. Upstream source and build instructions are available in [ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm); [FFmpeg](https://ffmpeg.org/) and its enabled codecs retain their respective notices. The media workspace links to the upstream license and source information. LibPDF is MIT, with Apache-2.0-derived fontbox code; pdf-lib is MIT; PDF.js is Apache-2.0. Other dependencies' package license files are authoritative.
