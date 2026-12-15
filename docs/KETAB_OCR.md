# OCR Studio (Ketab OCR in the browser)

Route: `/kits/pdf/ocr-studio` (catalogue slug `ocr-studio`, PDF category). Everything runs on the user's device:
page images go from the page to a same-origin Web Worker, the Ketab OCR models run in ONNX Runtime Web
(WebAssembly), and results come back the same way. No document, page image or extracted text is uploaded.

## What runs where

| Piece | Location | Notes |
|---|---|---|
| UI | `components/kits/ocr/OcrWorkbench.tsx`, `ocr.module.css` | Loaded only by `KitToolFrame` for `ocr-studio` (dynamic import). |
| Page helpers | `lib/kits/ocr/client.ts` | Worker client, PDF.js rendering at upstream resolution, embedded PDF text, page ranges, file sniffing. |
| Document model + text formats | `lib/kits/ocr/document.ts` | Blocks, TXT, Markdown, HTML (escaped, `default-src 'none'`), JSON. |
| Container exports | `lib/kits/ocr/exports.ts` | DOCX, EPUB 3, searchable PDF (lazy-loaded on export). |
| OCR engine (plain ES modules) | `public/ocr-studio/*.mjs` | Browser port of Ketab OCR; served with the Kits CSP. |
| Worker | `public/ocr-studio/worker.mjs` | Downloads, verifies and caches models; runs pages; cancel. |
| Offline | `public/ocr-studio/sw.js` | Scope `/kits/pdf/ocr-studio`; registered after the first successful run. |
| Runtime | `/kits-assets/ocr/` | `onnxruntime-web@1.31.1` (WASM build) copied by `scripts/prepare-kits-assets.mjs`. |

No server code, API route, database or paid service is involved. Unrelated Kits tools do not load any of it.

## Models

Pinned to Hugging Face `iw4p/ketab-ocr` revision `be242846e44186d500231c10f3ec3f9a5e43c535` (Apache-2.0), downloaded
by the browser from the Hub (CORS verified for both the `resolve` redirect and the CDN), checked against the SHA-256
of each file (`public/ocr-studio/models.mjs`) and stored in Cache Storage. A file whose size or hash differs is
rejected. Vercel serves none of the model bytes.

| Model | File | Size | Loaded | ORT Web 1.31.1 (WASM) |
|---|---|---|---|---|
| Reader v9 (CNN + transformer, CTC) | `models/v9.onnx` | 23.3 MB | always | works |
| Line finder (PP-OCRv5 mobile det) | `book/lines.onnx` | 4.8 MB | always | works |
| English line reader (PP-OCRv5) | `book/english.onnx` | 7.9 MB | opt-in | works |
| Couplet pairing | `book/couplets.onnx` | 7.7 MB | opt-in | works |
| Layout regions (RT-DETRv2) | `book/layout.onnx` | 171.7 MB | opt-in, desktop only (≥ 4 GB) | works, ~12 s/page in Node WASM |
| Table structure | `book/tables.onnx` | 7.8 MB | not used | **fails**: `ShapeInferenceError` in its `Loop` subgraph |

First use downloads 28.2 MB. Tables come from the layout model's table regions, with cells rebuilt from text
positions (upstream's own fallback, `tables.table_cells`). WebGPU is not enabled: it could not be verified here.
Threads need cross-origin isolation, which the site does not have, so inference uses one thread.

## Port fidelity

The JavaScript port follows upstream line by line, including OpenCV arithmetic that changes results:
fixed-point bilinear resize, INTER_AREA tables, elliptic morphology, Otsu, `minAreaRect`/`boxPoints` in float32
with OpenCV's hull start, pyclipper's integer offset, NumPy's half-to-even rounding.

Verified against upstream Python (`ketab_ocr` at `dcd7fb4`, same models, ONNX Runtime CPU):

- 4 real scanned Arabic pages (OpenITI *Irshad*): **same 99 boxes, identical text on 99/99 lines, same roles and
  reading order**.
- 279 real printed line images (5 Arabic books, 3 Persian books): **identical output on 279/279 lines**.
- 300 mixed Arabic/Persian/Latin/digit/bracket strings: bidi reconstruction identical.
- In Chrome (production build), the browser text of a real page equals the Python reference line for line.

Two deliberate differences from upstream, both documented in `NOTICE.txt`:

1. **Lines spanning two columns** (a title centred over two columns) are kept out of the column grouping and read
   in place. Upstream merges both columns and interleaves their lines. Single-column pages are unaffected.
2. **Orientation detection** (opt-in): quarter turns from line shapes, upside-down from reader confidence.

## Benchmarks

Confidence is the model's mean per-letter probability. It is not accuracy: on the Arabic books below it reads 97.8%
while the measured character error rate is 7–18%.

### Real printed lines with ground truth (OpenITI OCR_GS_Data, CC BY-NC-SA, not committed)

“Folded” maps Arabic ي/ى/ك to the model's Persian ی/ک and digits to one set; “no vowels” also drops harakat and
spaces around punctuation, because the labels mostly omit vowels the print has. The upstream authors note that
many OpenITI labels differ from the page, so these are upper bounds of the real error.

| set | lines | browser == Python | CER raw | CER folded | CER folded, no vowels | WER (same) | mean model confidence |
|---|---|---|---|---|---|---|---|
| ara/book_IbnAthir.Kamil | 40 | 40/40 | 22.31 | 16.29 | 14.23 | 34.59 | 97.7% |
| ara/book_IbnQutayba.Adab | 40 | 40/40 | 18.45 | 12.61 | 2.77 | 21.78 | 97.4% |
| ara/book_Jahiz.Hayawan | 40 | 40/40 | 15.69 | 8.89 | 5.60 | 30.45 | 97.4% |
| ara/book_Yacqubi.Tarikh | 40 | 40/40 | 15.37 | 8.90 | 6.03 | 33.33 | 98.2% |
| ara/lq_Dhahabi.Tarikh (low quality) | 40 | 40/40 | 19.91 | 11.42 | 4.07 | 21.41 | 98.3% |
| fas/fihi | 28 | 28/28 | 8.60 | 7.26 | 4.42 | 24.30 | 98.2% |
| fas/gulistan | 23 | 23/23 | 8.42 | 8.32 | 5.84 | 19.49 | 95.9% |
| fas/kalileh | 28 | 28/28 | 4.03 | 3.80 | 1.21 | 4.94 | 99.4% |
| **Arabic (all)** | 200 | 200/200 | 18.44 | 11.74 | 7.03 | 29.39 | 97.8% |
| **Persian (all)** | 79 | 79/79 | 6.57 | 5.95 | 3.29 | 15.07 | 97.9% |

### Rendered pages with exact ground truth

Text written for these tests, rendered by Chrome (Noto Naskh Arabic, Amiri, Vazirmatn), then degraded.
Page CER is over the whole page in reading order, so it includes reading-order mistakes.

| page | lines (GT / found) | browser == Python | CER % | CER % folded, no vowels | WER % folded | reading order |
|---|---|---|---|---|---|---|
| modern Arabic (Naskh) | 10 / 10 | yes | 8.26 | 0.14 | 0.9 | 100% |
| Persian (Vazirmatn) | 6 / 6 | yes | 0.00 | 0.00 | 0.0 | 100% |
| Arabic + English + digits | 5 / 5 | yes | 3.88 | 0.00 | 0.0 | 100% |
| Arabic, Amiri, no vowels | 5 / 5 | yes | 8.13 | 0.00 | 0.0 | 100% |
| Arabic, Naskh, full vowels | 5 / 5 | yes | 7.60 | 0.00 | 0.0 | 100% |
| Arabic, **Amiri, full vowels** | 5 / 25 | yes | 43.27 | 52.45 | 138.2 | 100% |
| two columns + title + footnote | 15 / 15 | no (fix 1) | 7.35 | 0.20 | 1.4 | 100% (Python: interleaved, 64% CER) |
| table (without layout model) | 6 / 16 | yes | 57.14 | 48.18 | 68.0 | cells read one by one |
| modern Arabic, ~70 dpi | 10 / 10 | yes | 9.85 | 1.63 | 7.8 | 100% |
| modern Arabic, uneven light | 10 / 10 | yes | 8.52 | 0.41 | 2.6 | 100% |
| modern Arabic, old-scan noise/blur | 10 / 10 | yes | 8.39 | 0.27 | 1.7 | 100% |
| modern Arabic, 2° skew | 10 / 10 | yes | 11.05 | 2.85 | 16.4 | 100% |
| modern Arabic, 90° (orientation on) | 10 / 10 | – | 8.26 | 0.14 | 0.9 | 100% (off: 99% CER, as Python) |
| modern Arabic, 180° (orientation on) | 10 / 10 | – | 8.26 | 0.14 | 0.9 | 100% (off: 85% CER, as Python) |
| Persian: ~70 dpi / uneven / old scan / skew 2° | 6 / 6 | yes | 0.00 / 0.00 / 0.00 / 0.49 | | | 100% |

With the layout model, the table page gives a 5 × 3 table with the right cells; 2 of 15 cells have digit errors.

Findings: raw Arabic CER is dominated by letter forms (the model writes Persian ک/ی and Persian digits — the
“Arabic letters” switch converts them, but cannot tell ى from ي). Full vowels in Naskh read correctly; in Amiri
the line finder boxes the vowel rows as separate lines (same in Python). A post-processing merge was tried and
made results worse, so it was not kept.

### Speed and memory

| | per page |
|---|---|
| Python, ONNX Runtime CPU, 1 thread | 0.6–1.5 s (synthetic), 2.5–3 s (real scans, ~23 lines) |
| Browser engine in Node, ORT Web WASM, 1 thread | 2–7 s (synthetic), ~9 s (real scans) |
| Chrome (production build), first page incl. 28 MB model download from cache-less state | ~10 s |
| Layout model added | +5–15 s |
| Orientation step | roughly ×2–3 |

WASM single-thread is about 3–4× slower than native multi-instruction CPU code; pages are processed one at a time
and each page's pixels are freed after reading. Peak resident memory (whole process, reader + finder, 2200 px pages): browser engine in Node 514–685 MB, Python
592–950 MB.

## Limits and safety

- Files: PDF/PNG/JPEG/WebP checked by magic bytes, ≤ 200 MB, ≤ 2000 pages, images ≤ 60 MP; pages rendered at
  200 dpi, ≤ 2200 px long side (as upstream), one page in memory at a time.
- Stop terminates the worker (an inference cannot be interrupted otherwise); models reload from Cache Storage.
- Extracted text is rendered as text (React, `textContent`), escaped in HTML/DOCX/EPUB exports.
- Settings let users remove the cached models.

## Not done / known gaps

- Table-structure model (see above). Searchable PDF export keeps an existing text layer in a scanned PDF.
- Upstream's TOC detection, bookmarks, English-figure rendering and book-level running-header analysis across pages
  are not ported; OCR Studio works page by page.
- WebGPU and multi-threading are off (unverified / no cross-origin isolation).
- Arabic is supported with the error rates above; it is not advertised as reliable Arabic OCR.

## Tests

- `pnpm test:ocr-studio` — engine and export checks against Python/OpenCV reference values
  (`scripts/fixtures/ocr/reference.json`); with `OCR_MODELS_DIR=<folder with the pinned models>` it also runs the
  real models in ORT Web on a rendered two-column page and compares with the Python output and ground truth.
- `pnpm test:ocr-studio-browser` — Chrome via `playwright-core`: model download + SHA check, OCR vs Python reference,
  box/line selection sync, statistics, all seven exports, line editing, offline reload and OCR, multi-page PDF with
  page range, cancel, kept results, mobile dark layout without horizontal overflow, file-type rejection.
  Env: `OCR_BASE_URL`, `OCR_FIXTURES`, optional `OCR_MODELS_DIR`, `OCR_EXPECT`, `CHROME_PATH`.
