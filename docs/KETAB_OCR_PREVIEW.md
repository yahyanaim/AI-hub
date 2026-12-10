# OCR Studio — experimental browser port

This draft integrates a preview-only OCR workspace into the existing Kits frame and Liquid Glass styles. It is **not production-ready**. The route is intentionally not registered in the 548-tool inventory and is marked noindex.

## Upstream and scope
- Upstream: https://github.com/iw4p/ketab-ocr (Apache-2.0)
- Models: https://huggingface.co/iw4p/ketab-ocr
- Browser adapter follows the published v9 reader tensor contract and DBNet line detection inputs. Detection geometry, normalization, visual-to-logical conversion and column ordering are approximations, not upstream parity.
- Printed Persian is the upstream target. Arabic recognition accuracy has not been established. No handwriting support.
- Local image/PDF preview, one-page-at-a-time recognition, line overlays, editable line text, confidence, elapsed time, copy, TXT/Markdown/JSON export. Results are cleared on page navigation.
- No model downloads or user document uploads are initiated to an external origin by the browser. Runtime and model assets are provisioned separately on the same origin.

## Required before actual inference
1. In a network-enabled development environment, obtain a pinned ONNX Runtime Web release (for example, inspect the dist directory of onnxruntime-web@1.22.0; confirm version and compatible WASM files). Copy its official ESM runtime and matching WASM/MJS files to public/kits-assets/ocr/. Do not load executable code from a third-party CDN.
2. Obtain upstream models/v9.onnx and book/lines.onnx from a reviewed, pinned Hugging Face revision. Verify SHA-256 and licensing, record the exact revision and checksums, then copy to public/kits-assets/ocr/v9.onnx and lines.onnx. Model metadata supplies the alphabet.
3. Include the upstream license and all required runtime notices in the distribution. Decide how to provision assets at build/deploy time; do not commit large binaries blindly.
4. Verify the runtime import, WASM paths, ONNX tensor shapes, CSP/worker permissions and local inference in a real browser. The preview explicitly reports missing assets or inference errors; it never generates mock OCR results.

## Test gates
- Run node scripts/ocr-studio-tests.mjs for synthetic core checks, pnpm typecheck and pnpm build.
- Compare original Python output with browser output on the exact same images; include scanned Persian and Arabic books, numbers, vowel marks, mixed scripts, columns, low contrast and rotated pages.
- Measure CER, actual download size, memory and processing time on desktop and low-memory Android/iOS. Validate cancellation and file cleanup. Compare detector boxes and reading order.
- Port upstream contrast normalization, DBNet polygon processing and UAX#9 logic or use validated equivalents. Test page boundaries and multi-column reading order, native PDF text, and document exports.
- Only after these checks add the production catalogue entry, update inventory/parity/SEO tests, integrate model caching with the existing service worker, and publish.

Not implemented: book-level layout regions, roles, footnotes, table structure, whole-document batch processing, DOCX/EPUB/searchable PDF, offline cache lifecycle, or validated Arabic support. These require further work; do not market them as available.
