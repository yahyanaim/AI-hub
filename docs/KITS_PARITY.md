# Kits functional parity review

The review covers the 548 tools originally added to AIHubTools. Public Jellykit descriptions were checked on 2026-12-07 and local implementations were updated on 2026-12-08. The [per-tool ledger](kits-parity.json) records the operations implemented, the associated local tests and the remaining known differences.

| Evidence | Tools |
| --- | ---: |
| Public reference pages read | 548 |
| Implementations updated | 205 |
| Known differences recorded | 17 |
| Complete reference runtime comparisons | 0 |

The last figure requires comparing the same inputs and outputs in both services. A tool without a recorded difference still needs that check. Browser checks confirmed PDF editing, export, search, batch page actions, and pixel comparison. A cropped PNG was independently checked at 240 × 240. The browser also displayed an Arabic Markdown preview, updated a CSV column profile after an edit, and extracted only the selected ZIP entry. The same PDF sample was searchable in Jellykit. These checks cover specific operations.

| Area | Local changes and verification |
| --- | --- |
| PDF editing | Page organization, object editing, forms, signatures, search and redaction. Poppler confirms a redacted export removes searchable source text. |
| PDF inspection and page tools | Automatic crop, N-up and booklet layouts, page stamping, dimensions, image extraction, metadata removal and encryption. Native PDF.js and pdf-lib tests inspect the actual outputs. |
| PDF viewing and comparison | Search, zoom, presentation, cropped screenshots, visual comparison modes and per-page reports. Synthetic component checks and real rendered PDF fixtures cover controls and pixels. |
| Document conversion | Browser print previews preserve structured Word, HTML and Markdown content. Positioned PowerPoint export retains supported slide geometry. Tests open representative Office archives and inspect rendered layouts or prepared markup. |
| Images and design | Layer editors, crop and resize controls, comparisons, metadata stripping, batch conversion, platform guides and generators. Native Canvas tests check pixels, formats and metadata. |
| Data and files | CSV/JSON editing, cleanup, charts and exports, typed mock data, selected ZIP extraction, hex search and folder summaries. Tests verify CSV, SQL, SVG, PDF and ZIP outputs. |
| Business documents | Ten document layouts, editable items, currency and document-specific terms, with arithmetic, pagination and Arabic font checks. |
| Media | Recording controls, waveforms, pitch, normalization, silence removal, fades, channel conversion and joins. Native fixtures and FFmpeg WebAssembly verify measured audio outputs. |
| Developer and security | SQL editing, cURL conversion, XML modes, Cron, SemVer, chmod, key generation, JWT and TOTP. Tests include independent parsers and published cryptographic vectors. |

The browser still needs to exercise pointer gestures, device permissions, worker integration, filenames and download behavior side by side with the reference. Jellykit also uses visual PDF text replacement. AIHubTools uses opt-in document recovery and retains its own interface. Office conversion fidelity and browser-dependent format support remain listed in the ledger. [Capability boundaries](KITS.md#capability-boundaries)

```sh
pnpm test:kits
pnpm test:kits-editors
pnpm test:kits-parity
pnpm test:kits-features
pnpm test:kits-live
pnpm test:kits-workspace
pnpm test:kits-profile
pnpm test:kits-media
pnpm test:kits-expanded
pnpm test:kits-components
pnpm test:kits-pdf-render
pnpm lint
pnpm typecheck
pnpm build
```
