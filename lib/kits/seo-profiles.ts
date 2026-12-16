export type KitFaq = { q: string; a: string }

export type FlagshipKitSeo = {
  title: string
  description: string
  keywords: string[]
  highlights: string[]
  steps: string[]
  faqs: KitFaq[]
}

export const FLAGSHIP_KIT_SEO: Record<string, FlagshipKitSeo> = {
  'ocr-studio': {
    title: 'OCR Studio — Free Offline Persian, Arabic & English OCR',
    description:
      'Extract editable text from scanned PDFs and book images locally in your browser using Ketab OCR & ONNX WebAssembly. Export Searchable PDF, DOCX, EPUB, and Markdown.',
    keywords: [
      'ocr online free',
      'arabic ocr',
      'persian ocr',
      'pdf to searchable pdf',
      'offline ocr browser',
      'ketab ocr',
      'scanned pdf to docx',
    ],
    highlights: [
      'Runs Ketab OCR v9 & PP-OCRv5 models 100% locally via ONNX WebAssembly — zero document uploads.',
      'Handles multi-column layouts, right-to-left (RTL) Persian/Arabic print, English lines, and poetry couplets.',
      'Interactive line-by-line editing synchronized with page bounding boxes and per-line confidence scores.',
      'Exports directly to Searchable PDF, Word (DOCX), EPUB, Markdown, HTML, JSON, and plain text.',
    ],
    steps: [
      'Drop a scanned PDF (up to 100 MB) or PNG/JPG/WebP page image into the OCR Studio stage.',
      'Open Settings to choose optional models (English line reader, auto-orientation, couplets, or layout regions), then click Extract page or specify a page range.',
      'Click any bounding box or line to review and edit text, then export as Searchable PDF, DOCX, EPUB, or Markdown.',
    ],
    faqs: [
      {
        q: 'Does OCR Studio upload my scanned PDFs or images to a server?',
        a: 'No. After the open-source ONNX models are downloaded once into your browser cache, every page is rendered and recognized strictly on your own device and even works offline.',
      },
      {
        q: 'Which languages and document layouts does OCR Studio support?',
        a: 'OCR Studio is built on Ketab OCR for printed Persian and Arabic-script books (with an Arabic letter-form toggle) and includes an optional English line reader plus multi-column, table, and couplet detection.',
      },
      {
        q: 'Can I turn a scanned PDF into a searchable PDF or Word document?',
        a: 'Yes. After extracting one or more pages, export directly to Searchable PDF (keeping the original page scan with an invisible selectable text layer), DOCX, EPUB, Markdown, HTML, JSON, or TXT.',
      },
    ],
  },
  'latex-editor': {
    title: 'Free Online LaTeX Editor & PDF to LaTeX Converter',
    description:
      'Compile XeLaTeX and pdfLaTeX locally in your browser or convert a PDF/CV to editable LaTeX while keeping the original PDF style, layout, and fonts.',
    keywords: [
      'online latex editor free',
      'pdf to latex converter',
      'edit pdf cv in latex',
      'xelatex browser compiler',
      'pdflatex online',
      'overleaf alternative free',
    ],
    highlights: [
      'Full local TeX engine supporting both pdfLaTeX and XeLaTeX (including Arabic/French/Unicode via fontspec & polyglossia).',
      'PDF-to-LaTeX converter defaults to Keep Original Style so CVs and formatted documents retain their exact colors, columns, and PDF fonts.',
      'Multi-file local project workspace with Saved Docs manager, ZIP import/export, error jump links, and live split PDF preview.',
    ],
    steps: [
      'Start from a template, upload a .tex/.zip project, or click Upload PDF in Keep Original Style mode to convert an existing CV or document.',
      'Edit your LaTeX source (or update the second argument of \\PDFText{id}{...} for layout-preserving PDF edits).',
      'Click Compile to build the PDF right on your device, preview it side-by-side, and download the compiled PDF or full ZIP archive.',
    ],
    faqs: [
      {
        q: 'How does PDF to LaTeX preserve my original CV design?',
        a: 'In Keep Original Style mode, AIHubTools anchors editable \\PDFText entries onto your original PDF layout and reuses compatible original PDF fonts on compile. You can also switch to Plain LaTeX Article for clean flowing source.',
      },
      {
        q: 'Does the LaTeX editor support Arabic, French accents, and Unicode?',
        a: 'Yes. Projects containing Unicode, fontspec, or Arabic automatically compile with XeLaTeX (including the bundled Amiri Arabic font) directly inside your browser.',
      },
      {
        q: 'Are my LaTeX files and uploaded CVs stored on your servers?',
        a: 'Never. Compilation runs locally via WebAssembly and your saved documents stay strictly in your browser IndexedDB storage, where you can delete any document at any time.',
      },
    ],
  },
  'meeting-studio': {
    title: 'Meeting Studio — Free Local Audio Recorder & AI Notes',
    description:
      'Record meetings or upload audio locally, transcribe with browser Whisper, edit timestamped transcripts, and export structured notes, decisions, and action items.',
    keywords: [
      'free meeting recorder online',
      'browser audio transcription',
      'whisper transcription online free',
      'meeting notes generator',
      'local meeting minutes tool',
    ],
    highlights: [
      'Captures microphone or browser audio locally with waveform monitoring and zero cloud recording bots.',
      'Transcribes audio directly in your browser using Whisper models and supports timestamped transcript editing.',
      'Exports clean transcripts, subtitles, and structured meeting minutes with action items.',
    ],
    steps: [
      'Start a local recording or drop an existing audio/video meeting file into Meeting Studio.',
      'Run transcription to generate editable, timestamped lines directly inside your browser.',
      'Review and edit notes, then export your transcript or meeting summary in your preferred format.',
    ],
    faqs: [
      {
        q: 'Does Meeting Studio join my call as a bot or upload my recordings?',
        a: 'No. Recording and Whisper transcription run locally inside your browser so private team calls and interviews stay on your device.',
      },
      {
        q: 'Can I upload an already recorded meeting audio file?',
        a: 'Yes. You can either record live or import an existing audio file to transcribe, review, and export structured notes.',
      },
      {
        q: 'What export formats are supported for meeting transcripts?',
        a: 'You can copy text directly or download clean plain text, Markdown notes, subtitle files, and printable PDF summaries.',
      },
    ],
  },
  'pdf-merge': {
    title: 'Merge PDF Online Free — Combine PDF Files Privately',
    description:
      'Combine multiple PDF files into one document directly in your browser with drag-and-drop page reordering. 100% free, zero file uploads, and no watermarks.',
    keywords: [
      'merge pdf free',
      'combine pdf files online',
      'join pdf without upload',
      'private pdf merger',
      'ilovepdf alternative',
    ],
    highlights: [
      'Merge multiple PDF documents in seconds without uploading sensitive contracts, CVs, or scans to external servers.',
      'Visual thumbnail preview to reorder, rotate, or remove individual pages before merging.',
      'No page limits, no watermarks, and no account required.',
    ],
    steps: [
      'Drop two or more PDF files into the Merge PDF workspace above.',
      'Drag thumbnails to reorder files or individual pages and remove any pages you do not need.',
      'Click Export/Download to save your combined PDF instantly on your device.',
    ],
    faqs: [
      {
        q: 'Is there a file count or watermark limit when merging PDFs?',
        a: 'No. Merge PDF is completely free with no watermarks, no daily caps, and no account sign-up.',
      },
      {
        q: 'Are my PDF files uploaded when I combine them?',
        a: 'Never. Merging happens locally inside your browser using client-side PDF processing, making it safe for private IDs, contracts, and CVs.',
      },
      {
        q: 'Can I reorder individual pages before merging?',
        a: 'Yes. The visual page organizer lets you rearrange or delete specific pages across uploaded PDFs before saving the final file.',
      },
    ],
  },
  'pdf-split': {
    title: 'Split PDF Online Free — Extract Pages Privately in Browser',
    description:
      'Split a PDF into separate files or extract custom page ranges (e.g., 1-3, 5, 8-10) locally on your device. Free, instant, and zero server uploads.',
    keywords: [
      'split pdf free',
      'extract pdf pages online',
      'separate pdf pages locally',
      'pdf page extractor',
    ],
    highlights: [
      'Split by custom page ranges, every N pages, or individual pages without re-encoding original PDF quality.',
      'Runs 100% locally in your browser — ideal for confidential invoices, diplomas, and legal filings.',
      'Outputs clean individual PDFs or a single bundled ZIP archive.',
    ],
    steps: [
      'Select or drop the PDF document you want to split.',
      'Enter the exact page ranges (such as 1-3, 5) or choose an every-N-pages split mode.',
      'Run the split and download the extracted PDF or ZIP archive immediately.',
    ],
    faqs: [
      {
        q: 'Does splitting a PDF reduce image or text quality?',
        a: 'No. Pages are copied losslessly into new PDF documents while preserving original fonts, vectors, and embedded images.',
      },
      {
        q: 'Can I extract non-consecutive pages like 1, 4-6, and 10?',
        a: 'Yes. You can specify any comma-separated mix of single pages and page ranges.',
      },
      {
        q: 'Is it safe for confidential documents?',
        a: 'Yes. Your PDF never leaves your browser or gets stored on any remote server.',
      },
    ],
  },
  'pdf-compress': {
    title: 'Compress PDF Online Free — Reduce PDF File Size Locally',
    description:
      'Shrink large PDF files for email, job applications, and portals directly inside your browser. Private local compression with zero uploads and no watermarks.',
    keywords: [
      'compress pdf free',
      'reduce pdf size online',
      'shrink pdf without upload',
      'pdf compressor for cv',
    ],
    highlights: [
      'Reduces PDF weight locally with lossless object optimization and optional image compression.',
      'Safeguard retains original bytes automatically if a file is already maximally compressed.',
      'Instant before/after file size comparison with zero server upload delay.',
    ],
    steps: [
      'Drop your oversized PDF into the Compress PDF workspace.',
      'Choose your compression level (lossless structure cleanup or balanced image reduction).',
      'Click Compress to compare the reduced size and download your smaller PDF.',
    ],
    faqs: [
      {
        q: 'Why does Compress PDF sometimes keep the original file size?',
        a: 'If your PDF is already tightly compressed, AIHubTools automatically preserves the original bytes so compression never makes your file larger.',
      },
      {
        q: 'Is my PDF compressed privately without uploading?',
        a: 'Yes. All PDF optimization runs locally on your own device in JavaScript/WebAssembly.',
      },
      {
        q: 'Does it work well for job application portals with 2 MB CV limits?',
        a: 'Yes. It is specifically built to shrink heavy scanned or Canva-exported CVs and portfolios to meet strict portal size limits.',
      },
    ],
  },
  'pdf-editor': {
    title: 'Free Online PDF Editor — Edit, Annotate & Organize Locally',
    description:
      'Edit, annotate, highlight, sign, reorder, and redact PDF documents right in your browser. 100% free local PDF studio with zero watermarks or sign-up.',
    keywords: [
      'free pdf editor online',
      'edit pdf without watermark',
      'annotate pdf in browser',
      'local pdf editor',
    ],
    highlights: [
      'Add text annotations, drawings, signatures, and visual page adjustments directly on rendered pages.',
      'Reorder, rotate, delete, or merge pages from additional PDFs in one unified studio.',
      'Zero watermarks, zero account walls, and 100% client-side privacy.',
    ],
    steps: [
      'Upload a PDF file to open it in the interactive visual PDF Editor.',
      'Use the toolbar to add text, highlight, draw, sign, or organize and rotate pages.',
      'Click Export PDF to save your updated document immediately to your device.',
    ],
    faqs: [
      {
        q: 'Does this free PDF editor add a watermark to exported files?',
        a: 'Never. Every PDF you edit and export on AIHubTools is clean and watermark-free.',
      },
      {
        q: 'Can I both annotate and reorder pages in the same session?',
        a: 'Yes. PDF Editor combines page management (reorder, rotate, delete, append) with text, signature, and annotation tools.',
      },
      {
        q: 'Are my edited documents saved on AIHubTools servers?',
        a: 'No. Everything runs locally in your browser memory and nothing is uploaded.',
      },
    ],
  },
  'pdf-sign': {
    title: 'Sign PDF Online Free — Draw or Place Signatures Privately',
    description:
      'Add your drawn, typed, or uploaded signature to any PDF contract or form directly in your browser. 100% private, watermark-free, and no account needed.',
    keywords: [
      'sign pdf online free',
      'add signature to pdf',
      'electronic pdf signer private',
      'sign contract locally',
    ],
    highlights: [
      'Draw a crisp signature with mouse or touch, type a styled signature, or import a transparent PNG signature.',
      'Place, resize, and position your signature accurately on any page of your PDF.',
      '100% local processing so sensitive contracts and forms never leave your computer or phone.',
    ],
    steps: [
      'Open the PDF contract or form you need to sign.',
      'Create your signature (draw, type, or upload) and place it on the signature line.',
      'Resize if needed and download your signed PDF immediately.',
    ],
    faqs: [
      {
        q: 'Are my contracts uploaded when I sign a PDF here?',
        a: 'No. Your PDF and signature are combined locally in your browser and never touch an external server.',
      },
      {
        q: 'Can I sign PDFs on mobile or tablet using touch?',
        a: 'Yes. The signature canvas supports smooth touch drawing on phones and tablets as well as mouse/trackpad on desktop.',
      },
      {
        q: 'Can I place initials or signatures on multiple pages?',
        a: 'Yes. Navigate to any page in the document and place signatures or date text wherever needed before exporting.',
      },
    ],
  },
  'pdf-unlock': {
    title: 'Unlock PDF Online Free — Remove PDF Password Locally',
    description:
      'Remove password restrictions and open protected PDFs locally in your browser when you have the authorized password. Fast, free, and 100% private.',
    keywords: [
      'unlock pdf free',
      'remove pdf password online',
      'decrypt pdf locally',
      'unlock protected pdf',
    ],
    highlights: [
      'Unlocks owner/user-protected PDFs (including AES-256) directly inside your browser.',
      'Removes print, copy, and edit restrictions for authorized documents without uploading.',
      'Preserves full page fidelity, fonts, and embedded graphics.',
    ],
    steps: [
      'Select or drop the password-protected PDF file into the workspace.',
      'Enter the authorized document password to decrypt it locally.',
      'Download the unlocked PDF copy immediately.',
    ],
    faqs: [
      {
        q: 'Does Unlock PDF upload my password or encrypted file?',
        a: 'No. Both your password and PDF stay strictly inside your browser session and are never transmitted over the network.',
      },
      {
        q: 'Does it support modern AES-256 encrypted PDFs?',
        a: 'Yes. The local PDF engine supports standard and AES-256 encrypted PDFs when unlocked with valid credentials.',
      },
      {
        q: 'Can this crack a PDF whose password I do not know?',
        a: 'No. Unlock PDF is designed for authorized decryption of files you own or have permission to unlock.',
      },
    ],
  },
  'pdf-to-images': {
    title: 'PDF to Images Converter — Export PDF Pages as PNG or JPG',
    description:
      'Convert every page of a PDF into high-resolution PNG or JPEG images locally in your browser. Batch export as ZIP with zero uploads or watermarks.',
    keywords: [
      'pdf to png free',
      'pdf to jpg converter',
      'convert pdf pages to images',
      'pdf to image locally',
    ],
    highlights: [
      'Renders crisp high-DPI PNG or JPEG images from every PDF page using real local encoders.',
      'Choose custom resolution/scale and image quality for presentations, social media, or archives.',
      'Download individual page images or all pages bundled in a ZIP file.',
    ],
    steps: [
      'Drop your PDF into the PDF to Images tool.',
      'Pick your target format (PNG for sharp text/diagrams or JPEG for smaller photos) and scale.',
      'Convert and download the rendered page images instantly.',
    ],
    faqs: [
      {
        q: 'Should I choose PNG or JPEG when converting a PDF?',
        a: 'Choose PNG for sharp text, diagrams, slides, and CVs; choose JPEG for photo-heavy pages when you want smaller file sizes.',
      },
      {
        q: 'Can I convert multi-page PDFs in one click?',
        a: 'Yes. All pages are rendered locally in sequence and can be downloaded individually or together.',
      },
      {
        q: 'Are converted images watermarked or resized down?',
        a: 'No. You control the export scale and receive clean, full-resolution images with no watermarks.',
      },
    ],
  },
  'images-to-pdf': {
    title: 'Images to PDF Converter — Combine PNG, JPG & WebP to PDF',
    description:
      'Turn PNG, JPEG, and WebP photos or scans into a single clean PDF document locally in your browser. Reorder images, set margins, and export free.',
    keywords: [
      'images to pdf free',
      'jpg to pdf converter',
      'png to pdf online',
      'photos to pdf locally',
    ],
    highlights: [
      'Combines multiple PNG, JPG, and WebP images into a single printable PDF in seconds.',
      'Supports custom page sizing, orientation, and margins for neat document scans.',
      '100% browser-based — ideal for combining ID scans, receipts, and study notes privately.',
    ],
    steps: [
      'Select or drop all images you want to include in your PDF.',
      'Arrange the image order and adjust page size or margin options.',
      'Click Create/Process to build and download your unified PDF instantly.',
    ],
    faqs: [
      {
        q: 'Which image formats can I combine into a PDF?',
        a: 'Images to PDF supports PNG, JPEG/JPG, and WebP files, and you can mix formats in the same PDF.',
      },
      {
        q: 'Are my scanned receipts or ID photos uploaded to a server?',
        a: 'Never. The PDF is assembled locally in your browser so private photos stay on your device.',
      },
      {
        q: 'Can I use this on my phone to combine camera photos into one PDF?',
        a: 'Yes. Select multiple photos directly from your mobile gallery and export a single PDF in seconds.',
      },
    ],
  },
  'pdf-redact': {
    title: 'Redact PDF Online Free — Permanently Black Out Sensitive Info',
    description:
      'Visually select and redact sensitive names, numbers, or clauses from PDF pages directly in your browser. Zero uploads so confidential data stays private.',
    keywords: [
      'redact pdf free',
      'black out text in pdf',
      'hide sensitive info pdf locally',
      'private pdf redaction',
    ],
    highlights: [
      'Mark exact regions on any PDF page to obscure sensitive personal, legal, or financial details.',
      'Runs 100% locally — sensitive unredacted files never travel across the internet.',
      'Simple visual box drawing with immediate preview before exporting.',
    ],
    steps: [
      'Open your PDF document in the Redact PDF workspace.',
      'Draw redaction boxes over the text, numbers, or areas you need to conceal.',
      'Export the redacted PDF copy and verify it in a PDF reader before sharing.',
    ],
    faqs: [
      {
        q: 'Why is local browser redaction safer than cloud PDF redactors?',
        a: 'Because the unredacted original document containing private data is never uploaded to any third-party server.',
      },
      {
        q: 'Should I verify the exported PDF before sharing?',
        a: 'Always open the exported file and try selecting text over redacted areas to verify your compliance needs are met.',
      },
      {
        q: 'Is Redact PDF free to use without sign-up?',
        a: 'Yes. It is 100% free with no account required and no watermarks.',
      },
    ],
  },
  'pdf-studio': {
    title: 'PDF Studio — All-in-One Browser PDF Editor, Organizer & Signer',
    description:
      'Complete local PDF studio to edit, annotate, sign, merge, reorder, and export PDF documents in one fast workspace. Free, private, and watermark-free.',
    keywords: [
      'pdf studio online free',
      'all in one pdf tool',
      'browser pdf workbench',
      'private pdf workspace',
    ],
    highlights: [
      'All-in-one visual workbench combining page organization, annotations, signatures, and clean PDF export.',
      'Fast multi-page thumbnail sidebar and zoomable high-DPI canvas.',
      'Zero uploads, zero watermarks, and zero subscriptions.',
    ],
    steps: [
      'Drop one or more PDF files into PDF Studio.',
      'Organize pages, add annotations or signatures, and adjust layout controls from the studio panel.',
      'Export your finished PDF directly to your device.',
    ],
    faqs: [
      {
        q: 'What is the difference between PDF Studio and single PDF tools?',
        a: 'PDF Studio brings editing, signing, page reordering, and merging together in one continuous workspace so you do not have to switch tools between steps.',
      },
      {
        q: 'Does PDF Studio work with multi-page reports and books?',
        a: 'Yes. It supports multi-page navigation, page reordering, rotation, and selective page deletion locally.',
      },
      {
        q: 'Is my work kept private?',
        a: 'Yes. All PDF rendering and exporting runs exclusively inside your browser.',
      },
    ],
  },
  'photo-editor': {
    title: 'Free Online Photo Editor — Layered Browser Image Studio',
    description:
      'Edit photos with adjustments, filters, crop, resize, rotation, text overlays, and layers right in your browser. 100% local, fast, and watermark-free.',
    keywords: [
      'free online photo editor',
      'browser image editor',
      'crop resize filter photo online',
      'local photo studio',
    ],
    highlights: [
      'Full interactive canvas supporting crop, resize, rotation, color/light filters, annotations, and layer controls.',
      'Instant non-destructive preview with lossless PNG, JPEG, and WebP export.',
      'Runs 100% locally — your photos are never uploaded to external servers.',
    ],
    steps: [
      'Open a PNG, JPG, or WebP photo into the Photo Editor canvas.',
      'Adjust crop, transform, color filters, or add text and visual layers using the inspector.',
      'Choose your output format and quality, then download your edited image.',
    ],
    faqs: [
      {
        q: 'Does Photo Editor compress or watermark my exported photos?',
        a: 'No. You control the export format (PNG, JPEG, WebP) and quality slider, and no watermark is ever added.',
      },
      {
        q: 'Are my personal photos uploaded while editing?',
        a: 'Never. All canvas rendering and image encoding happen locally on your device.',
      },
      {
        q: 'Can I undo edits and reorder layers?',
        a: 'Yes. The studio inspector supports layer ordering, duplication, locking, and non-destructive adjustments.',
      },
    ],
  },
  'image-compress': {
    title: 'Image Compressor — Compress PNG, JPG & WebP Locally',
    description:
      'Reduce PNG, JPEG, and WebP image file sizes for faster websites and smaller uploads right in your browser. Zero server uploads and instant quality preview.',
    keywords: [
      'compress image online free',
      'tinypng alternative local',
      'reduce jpg png webp size',
      'web image optimizer',
    ],
    highlights: [
      'Compresses PNG, JPEG, and WebP images locally with real-time quality control and size savings readout.',
      'Great for speeding up web LCP, blog posts, e-commerce listings, and email attachments.',
      'Zero file count paywalls and zero cloud uploads.',
    ],
    steps: [
      'Drop one or more PNG, JPG, or WebP images into Image Compressor.',
      'Adjust the target quality or maximum dimensions to balance clarity and weight.',
      'Preview the output and download your optimized image immediately.',
    ],
    faqs: [
      {
        q: 'Which format gives the smallest file size for websites?',
        a: 'WebP typically achieves 25–35% smaller file sizes than JPEG and PNG at equivalent visual quality.',
      },
      {
        q: 'Are my images uploaded to compress them?',
        a: 'No. Compression runs directly inside your browser so private photos never leave your device.',
      },
      {
        q: 'Is there a daily file limit like TinyPNG?',
        a: 'No. Because processing runs locally on your own computer or phone, there are no artificial file limits.',
      },
    ],
  },
  'image-convert': {
    title: 'Image Converter — Convert PNG, JPG, WebP & AVIF Locally',
    description:
      'Convert images between PNG, JPEG, WebP, and other web formats instantly inside your browser. Lossless quality control, zero uploads, and 100% free.',
    keywords: [
      'image converter online free',
      'webp to png converter',
      'png to jpg converter',
      'convert image locally',
    ],
    highlights: [
      'Converts between PNG, JPG/JPEG, WebP, and web-ready formats instantaneously in your browser.',
      'Preserves transparency when converting to PNG or WebP and lets you tune JPEG/WebP quality.',
      'No upload waiting times and complete client-side privacy.',
    ],
    steps: [
      'Drop the source image (e.g., WebP, PNG, or JPG) into Image Converter.',
      'Select your desired output format and optional quality or background settings.',
      'Click Convert and download your new image right away.',
    ],
    faqs: [
      {
        q: 'Can I convert WebP images to standard PNG or JPG?',
        a: 'Yes. Drop any WebP file, choose PNG (for transparency) or JPG (for universal compatibility), and download immediately.',
      },
      {
        q: 'Does converting PNG to JPG affect transparent backgrounds?',
        a: 'JPEG does not support transparency, so transparent areas are filled cleanly with a solid background color while PNG and WebP preserve full alpha transparency.',
      },
      {
        q: 'Do I need to wait for server queues?',
        a: 'No. Conversion executes locally in your browser in milliseconds.',
      },
    ],
  },
  'screenshot-studio': {
    title: 'Screenshot Studio — Beautify Screenshots with Gradients & Frames',
    description:
      'Turn plain product and code screenshots into polished social-ready visuals with gradients, window frames, shadows, and padding locally in your browser.',
    keywords: [
      'screenshot beautifier free',
      'product mockup screenshot tool',
      'browser screenshot studio',
      'shots.so alternative free',
    ],
    highlights: [
      'Wrap screenshots in clean backgrounds, rounded corners, realistic shadows, and presentation padding.',
      'Ideal for Product Hunt launches, X/Twitter demos, LinkedIn posts, and documentation.',
      '100% local rendering with crisp high-DPI PNG export and zero watermarks.',
    ],
    steps: [
      'Paste or upload any app, website, or code screenshot.',
      'Customize background gradients, padding, corner radius, and framing controls.',
      'Download your polished high-resolution visual ready to share.',
    ],
    faqs: [
      {
        q: 'Does Screenshot Studio add a watermark to exported images?',
        a: 'No. All exports are completely clean and free for personal or commercial launches.',
      },
      {
        q: 'Can I use Screenshot Studio for Product Hunt and social launch assets?',
        a: 'Yes. You can quickly produce crisp framed product shots for Product Hunt, X, GitHub READMEs, and slide decks.',
      },
      {
        q: 'Are my product screenshots uploaded anywhere?',
        a: 'Never. Everything renders locally in your browser canvas, keeping unreleased UI designs confidential.',
      },
    ],
  },
  'json-studio': {
    title: 'JSON Studio — Format, Validate, Query & Edit JSON Online',
    description:
      'Beautify, minify, validate, sort keys, and inspect large JSON payloads locally in your browser. Zero data sent to servers — safe for API keys and logs.',
    keywords: [
      'json formatter online',
      'json validator free',
      'json studio local',
      'prettify minify json',
    ],
    highlights: [
      'Instant JSON formatting, minifying, key sorting, and syntax error highlighting.',
      'Handles nested payloads cleanly with search, tree/table inspection, and one-click copy/export.',
      '100% client-side — safe for sensitive API responses, webhooks, and production configs.',
    ],
    steps: [
      'Paste raw JSON or drop a .json file into JSON Studio.',
      'Click Format, Minify, or Sort Keys, or inspect validation errors immediately.',
      'Copy the cleaned output or download the formatted JSON file.',
    ],
    faqs: [
      {
        q: 'Is it safe to paste sensitive API responses into JSON Studio?',
        a: 'Yes. JSON parsing, formatting, and validation run 100% inside your browser and no payload is ever transmitted to a server.',
      },
      {
        q: 'Can JSON Studio help locate syntax errors in broken JSON?',
        a: 'Yes. Invalid JSON immediately reports clear syntax feedback so you can fix trailing commas, missing quotes, or mismatched brackets.',
      },
      {
        q: 'Can I sort JSON keys alphabetically for cleaner diffs?',
        a: 'Yes. Use the built-in Sort action to normalize key ordering before comparing payloads or committing config files.',
      },
    ],
  },
  'csv-studio': {
    title: 'CSV Studio — View, Clean, Filter & Convert CSV Tables Locally',
    description:
      'Open, edit, filter, sort, deduplicate, and export CSV/TSV spreadsheets directly in your browser without Excel. 100% private local processing.',
    keywords: [
      'csv viewer online free',
      'csv editor browser',
      'clean csv online locally',
      'csv to json converter',
    ],
    highlights: [
      'Interactive spreadsheet grid for inspecting, editing, sorting, and filtering CSV files in seconds.',
      'Undo/redo history, pagination for large tables, and instant CSV/JSON export.',
      '100% local execution so customer lists and financial exports never leave your device.',
    ],
    steps: [
      'Drop a .csv file or paste delimited data into CSV Studio.',
      'Edit cells inline, filter rows, sort columns, or clean formatting.',
      'Export your updated dataset as CSV or JSON with one click.',
    ],
    faqs: [
      {
        q: 'Does CSV Studio upload my spreadsheet data?',
        a: 'Never. CSV parsing, editing, and exporting happen entirely inside your browser memory.',
      },
      {
        q: 'Can I edit individual cells and undo mistakes?',
        a: 'Yes. CSV Studio supports inline cell editing along with undo and redo controls.',
      },
      {
        q: 'Can I convert my cleaned CSV into JSON?',
        a: 'Yes. Once your table looks right, export directly to JSON or clean UTF-8 CSV.',
      },
    ],
  },
  'qr-generator': {
    title: 'Free QR Code Generator — Custom PNG & SVG QR Codes Locally',
    description:
      'Generate crisp, static QR codes for URLs, text, Wi-Fi, and contacts right in your browser. Unlimited scans, never expires, PNG & SVG download, 100% free.',
    keywords: [
      'free qr code generator',
      'static qr code no expiry',
      'svg qr code generator',
      'qr code maker free',
    ],
    highlights: [
      'Creates true static QR codes that never expire and never route through tracking redirects.',
      'Customize colors, size, and error correction level with instant live preview.',
      'Export vector SVG (for print/flyers) or high-resolution PNG.',
    ],
    steps: [
      'Enter your website link, text, or payload in the QR Code Generator.',
      'Customize colors, margin, or error correction settings if needed.',
      'Download your static QR code in PNG or vector SVG format.',
    ],
    faqs: [
      {
        q: 'Do QR codes created on AIHubTools expire or have scan limits?',
        a: 'Never. Every QR code is encoded directly as a static QR code with zero redirect servers, so it works forever with unlimited scans.',
      },
      {
        q: 'Can I download vector SVG QR codes for printing?',
        a: 'Yes. Vector SVG scales infinitely without blur, making it ideal for business cards, posters, and packaging.',
      },
      {
        q: 'Are my QR contents tracked?',
        a: 'No. QR generation happens locally inside your browser without storing or tracking your links.',
      },
    ],
  },
  'markdown-editor': {
    title: 'Free Online Markdown Editor — Live Split Preview & Export',
    description:
      'Write and preview GitHub-flavored Markdown side-by-side with word counts, formatting shortcuts, and instant export to HTML, Markdown, or PDF locally.',
    keywords: [
      'online markdown editor free',
      'markdown live preview',
      'markdown to html pdf',
      'readme editor online',
    ],
    highlights: [
      'Clean split-screen Markdown authoring with instant rendered preview.',
      'Great for GitHub READMEs, technical specs, study notes, and documentation.',
      'Runs 100% locally in your browser with instant copy and export.',
    ],
    steps: [
      'Write or paste your Markdown text in the editor pane.',
      'Check headings, tables, lists, and code blocks in real time.',
      'Copy formatted output or export your document immediately.',
    ],
    faqs: [
      {
        q: 'Does Markdown Editor support tables and fenced code blocks?',
        a: 'Yes. Standard GitHub-flavored Markdown syntax including headings, lists, links, tables, and code blocks renders live.',
      },
      {
        q: 'Are my notes saved to a remote database?',
        a: 'No. Everything stays locally in your browser so private drafts and internal specs remain confidential.',
      },
      {
        q: 'Can I export my Markdown to HTML or PDF?',
        a: 'Yes. You can copy or export clean HTML/Markdown, or use our Markdown-to-PDF Kit for printable documents.',
      },
    ],
  },
  'password-generator': {
    title: 'Strong Password Generator — Cryptographic Local Passwords',
    description:
      'Generate cryptographically strong, random passwords locally using Web Crypto API (crypto.getRandomValues). Zero network calls, customizable length and symbols.',
    keywords: [
      'strong password generator',
      'secure random password local',
      'web crypto password generator',
      'free password maker',
    ],
    highlights: [
      'Uses your browser’s hardware-backed Web Crypto API (crypto.getRandomValues) for true randomness.',
      'Customize length, uppercase, lowercase, digits, symbols, and ambiguous character exclusion.',
      'Zero server requests — generated passwords exist only on your screen.',
    ],
    steps: [
      'Choose your desired password length (16+ characters recommended) and character sets.',
      'Click Generate to create a fresh cryptographically random password locally.',
      'Copy the password directly into your password manager.',
    ],
    faqs: [
      {
        q: 'Are generated passwords ever logged or sent over the internet?',
        a: 'Never. Generation uses your browser’s built-in Web Crypto API locally with zero network transmission.',
      },
      {
        q: 'How long should a strong password be?',
        a: 'For critical accounts (email, banking, cloud), use at least 16–24 random characters mixing letters, numbers, and symbols.',
      },
      {
        q: 'Can I exclude look-alike characters like l, 1, O, and 0?',
        a: 'Yes. Adjust the character set options to tailor passwords to any site’s requirements.',
      },
    ],
  },
  'zip-tool': {
    title: 'Online ZIP Extractor & Creator — Unzip Files Privately Locally',
    description:
      'Open, inspect, extract, and create ZIP archives right in your browser without installing software. 100% local processing with zero file uploads.',
    keywords: [
      'unzip online free',
      'zip extractor browser',
      'create zip file locally',
      'open zip without upload',
    ],
    highlights: [
      'Inspect ZIP archive contents before extracting and download individual files or the whole bundle.',
      'Package multiple documents or assets into a clean ZIP archive locally.',
      'Zero uploads — safe for private project folders and confidential attachments.',
    ],
    steps: [
      'Drop a .zip archive to inspect and extract its contents, or drop multiple files to create a new ZIP.',
      'Browse the file list and choose the files you want to extract or include.',
      'Download extracted files or your new ZIP archive immediately.',
    ],
    faqs: [
      {
        q: 'Does ZIP Extractor upload my archives to extract them?',
        a: 'No. Extraction and compression happen entirely inside your browser using local JavaScript.',
      },
      {
        q: 'Can I preview which files are inside a ZIP before downloading?',
        a: 'Yes. The archive contents list shows file paths and sizes so you can inspect everything safely first.',
      },
      {
        q: 'Does it work on Chromebooks, iPhones, and Android?',
        a: 'Yes. It runs in any modern desktop or mobile browser with no app installation needed.',
      },
    ],
  },
  'regex-tester': {
    title: 'Online Regex Tester — Live Regular Expression Debugger',
    description:
      'Test, debug, and match JavaScript regular expressions with real-time highlighting, capture groups, and flags right in your browser. 100% local and free.',
    keywords: [
      'regex tester online free',
      'regular expression debugger',
      'javascript regex tester',
      'regex match highlighter',
    ],
    highlights: [
      'Instant real-time match highlighting and capture group inspection as you type.',
      'Supports standard JavaScript flags (g, i, m, s, u) with clear syntax error reporting.',
      'Runs 100% locally — safe for testing patterns against real log lines or internal data.',
    ],
    steps: [
      'Enter your regular expression pattern and select any flags (global, case-insensitive, multiline).',
      'Paste sample text or log lines into the test input box.',
      'Inspect highlighted matches and captured groups in real time.',
    ],
    faqs: [
      {
        q: 'Which regex flavor does Regex Tester use?',
        a: 'It runs your browser’s native ECMAScript (JavaScript) RegExp engine so matches match production JS/TS behavior exactly.',
      },
      {
        q: 'Is it safe to paste production logs into Regex Tester?',
        a: 'Yes. All pattern matching executes strictly on your own device with zero server requests.',
      },
      {
        q: 'Does it display capture groups and match indices?',
        a: 'Yes. Matched groups and detailed match breakdowns appear immediately alongside your test string.',
      },
    ],
  },
  'invoice-generator': {
    title: 'Free Invoice Generator — Create & Download Printable PDF Invoices',
    description:
      'Create clean, professional PDF invoices with line items, taxes, discounts, and currency formatting right in your browser. Zero sign-up, zero watermarks.',
    keywords: [
      'free invoice generator pdf',
      'freelance invoice maker online',
      'create invoice without signup',
      'printable pdf invoice',
    ],
    highlights: [
      'Builds crisp, print-ready PDF invoices with itemized services, tax/VAT calculations, and payment notes.',
      'Supports custom currency symbols (MAD, USD, EUR, GBP, etc.) for Moroccan and international freelancers.',
      '100% local in your browser — client billing details never leave your device.',
    ],
    steps: [
      'Fill in your business details, client info, invoice number, and currency.',
      'Add line items, quantities, rates, and any applicable tax or discount.',
      'Click Create PDF to preview and download a clean, watermark-free invoice.',
    ],
    faqs: [
      {
        q: 'Can I create invoices in MAD (Moroccan Dirham), EUR, or USD?',
        a: 'Yes. You can set any currency code or symbol along with custom tax rates and payment terms.',
      },
      {
        q: 'Does Invoice Generator store my client billing details?',
        a: 'No. Your invoice data stays strictly in your browser and the PDF is generated locally on your device.',
      },
      {
        q: 'Are exported PDF invoices watermark-free?',
        a: 'Yes. Every invoice is completely clean and ready to send directly to clients.',
      },
    ],
  },
  'esign-studio': {
    title: 'Free E-Sign & Stamp Studio — Sign PDF & Add Official Stamps Locally',
    description:
      'Draw, type, or upload electronic signatures, create circular or rectangular company stamps, and sign multi-page PDFs 100% locally with zero uploads or accounts.',
    keywords: [
      'sign pdf online free',
      'electronic signature studio',
      'pdf stamp maker free',
      'docusign free local alternative',
    ],
    highlights: [
      'Draw smooth ink signatures, type in cursive styles, or upload a photo with automatic white-background removal.',
      'Built-in Official Company Stamp creator (round & box stamps) with custom organization name, status, date, and ink color.',
      'Drag, resize, apply across all PDF pages in one click, and save your signatures in a private local browser vault.',
    ],
    steps: [
      'Open your PDF or click "Try sample contract" to test immediately.',
      'Draw, type, or design a signature or official company stamp in the left panel.',
      'Drag and resize on any PDF page, optionally apply to all pages, and click Download Signed PDF.',
    ],
    faqs: [
      {
        q: 'Are my signed PDF contracts or signatures uploaded to any server?',
        a: 'Never. All PDF rendering, stamp generation, and signature embedding happen locally inside your browser.',
      },
      {
        q: 'Can I sign or stamp every page of a multi-page PDF at once?',
        a: 'Yes. Select any placed signature or stamp and click "Apply selected to all pages" to duplicate it across every page.',
      },
      {
        q: 'Does it save my signature so I do not have to redraw it?',
        a: 'Yes. Created signatures and stamps are saved in your browser local storage vault until you clear them.',
      },
    ],
  },
  'spreadsheet-editor': {
    title: 'Free Online Excel & Table Editor (.xlsx / .csv) — Formulas & Export Locally',
    description:
      'Open, create, and edit Excel (.xlsx) and CSV spreadsheets in your browser with live formulas (SUM, AVERAGE, IF, ROUND), multiple sheets, sorting, and local export.',
    keywords: [
      'online excel editor free',
      'edit xlsx in browser',
      'browser spreadsheet with formulas',
      'free excel alternative no sign up',
    ],
    highlights: [
      'Opens and exports real Microsoft Excel (.xlsx) workbooks with multiple sheets plus CSV and PDF.',
      'Built-in safe formula engine supporting SUM, AVERAGE, MIN, MAX, COUNT, ROUND, ABS, IF, CONCAT, and math expressions.',
      'Ready-to-use templates (Monthly Budget, Invoice & Tax) with instant sorting, search, and bold/currency formatting.',
    ],
    steps: [
      'Start with a built-in template or click "Open .xlsx / .csv" to load your own spreadsheet.',
      'Double-click any cell or use the formula bar (fx) to edit values and formulas like =SUM(B2:B6).',
      'Click "Download Excel (.xlsx)", CSV, or PDF to save your updated workbook locally.',
    ],
    faqs: [
      {
        q: 'Does Excel & Table Editor open real .xlsx files?',
        a: 'Yes. It reads and writes standards-compliant .xlsx workbooks directly in your browser using local ZIP/XML parsing.',
      },
      {
        q: 'Which Excel formulas are supported?',
        a: 'You can use SUM, AVERAGE/AVG, MIN, MAX, COUNT, COUNTA, ROUND, ABS, IF, CONCAT, cell ranges (A1:B10), and arithmetic expressions.',
      },
      {
        q: 'Is my financial or client spreadsheet uploaded anywhere?',
        a: 'No. Every calculation and export runs 100% locally on your device with zero uploads.',
      },
    ],
  },
  'word-editor': {
    title: 'Free Online Word & Document Editor (.docx) — Write, Format & Export Locally',
    description:
      'Open, write, and edit Word (.docx) documents in your browser with headings, tables, Arabic RTL/LTR support, auto-save, and instant export to DOCX, PDF, or Markdown.',
    keywords: [
      'online word editor free',
      'edit docx in browser',
      'free word processor arabic rtl',
      'docx editor no sign up',
    ],
    highlights: [
      'Opens existing .docx, Markdown, HTML, and TXT files directly into a clean page editor.',
      'Full formatting toolbar with headings, lists, tables, fonts, alignment, and 1-click Arabic RTL / LTR switching.',
      'Auto-saves drafts locally in your browser and exports real Microsoft Word (.docx), PDF, and Markdown files.',
    ],
    steps: [
      'Choose a template (Project Proposal, Cover Letter, Arabic RTL) or open an existing .docx file.',
      'Edit text, format headings, add bullet lists or tables, and adjust alignment or RTL/LTR direction.',
      'Click "Word (.docx)", "PDF", or "MD" to export your finished document locally.',
    ],
    faqs: [
      {
        q: 'Can I open an existing Microsoft Word (.docx) file and save it back as .docx?',
        a: 'Yes. Word & Document Editor converts .docx locally into editable formatting and exports standards-compliant .docx files.',
      },
      {
        q: 'Does it support Arabic documents (Right-to-Left)?',
        a: 'Yes. Toggle the RTL (عربي) button in the toolbar or load the Arabic template for full RTL writing and DOCX/PDF export.',
      },
      {
        q: 'Are my drafts stored in the cloud?',
        a: 'No. Auto-saved drafts stay strictly in your browser local storage and are never sent to any server.',
      },
    ],
  },
  'presentation-editor': {
    title: 'Free Online PowerPoint & Slide Editor (.pptx / .ppt) — Edit & Present Locally',
    description:
      'Open, create, and edit PowerPoint (.pptx, .ppt, .potx, .ppsx) slide decks in your browser with themes, shapes, charts, speaker notes, presenter mode, and PDF export. Zero uploads.',
    keywords: [
      'online powerpoint editor free',
      'edit pptx in browser',
      'free slide deck editor no sign up',
      'local powerpoint alternative wasm',
    ],
    highlights: [
      'Opens and saves real Microsoft PowerPoint (.pptx) presentations and imports legacy .ppt, .pot, and .pps decks locally.',
      'Full slide studio with master themes, layouts, vector shapes, charts, transitions, animations, speaker notes, and presenter view.',
      'Export finished decks to .pptx, PDF, PNG/JPEG slide images, animated GIFs, or text outlines directly on your device.',
    ],
    steps: [
      'Click "Choose presentation" to open a .pptx/.ppt file, or click "Create blank presentation" to start fresh.',
      'Add slides, apply themes, insert shapes, images, tables, or speaker notes, and preview in slideshow mode.',
      'Save back to .pptx or export your slides to PDF, PNG, or GIF without uploading a single byte.',
    ],
    faqs: [
      {
        q: 'Can I open and edit real Microsoft PowerPoint (.pptx and .ppt) files?',
        a: 'Yes. PowerPoint & Slide Editor runs DeckCraft WebAssembly locally to open, edit, and save .pptx files and import legacy .ppt presentations.',
      },
      {
        q: 'Can I present slides fullscreen or export my presentation to PDF?',
        a: 'Yes. You can launch fullscreen slideshow & presenter mode and export slides to PDF, PNG, JPEG, or animated GIF locally.',
      },
      {
        q: 'Are my confidential pitch decks or slides uploaded to a server?',
        a: 'No. The entire WebAssembly studio runs 100% locally in your browser with zero file uploads and no sign-up required.',
      },
    ],
  },
  'architecture-studio': {
    title: 'Free Online Software Architecture & Conception Studio (Archify) — UML, ERD & System Maps',
    description:
      'Design system architecture, UML Class, ERD (MCD/MLD), Sequence, Lifecycle, and Workflow diagrams using Archify JSON-IR with Classic, Signal Flow, Blueprint, and Editorial presets. Export SVG, PNG, HTML, and JSON locally.',
    keywords: [
      'archify architecture diagram online',
      'software conception uml erd tool free',
      'system design diagram studio browser',
      'mcd mld class sequence diagram generator',
    ],
    highlights: [
      'Compatible with tt-a1i/archify JSON-IR across 6 conception models: Architecture, Database ERD (MCD/MLD), UML Class, Sequence, Lifecycle FSM, and Swimlane Workflow.',
      '4 Archify visual presets (Classic, Signal Flow animated edges, Blueprint, Editorial) plus interactive Focus Lens, Guided Views, and Light/Dark canvas.',
      'Visual node/relation builder synced live with the JSON-IR editor and 1-click local export to SVG, 2x Retina PNG, standalone HTML, and Archify JSON.',
    ],
    steps: [
      'Pick a conception model (System Architecture, ERD, UML Class, Sequence, Lifecycle, or Workflow) or import an Archify .json file.',
      'Add components, entities, classes, or links visually—or edit the Archify JSON-IR directly with instant live rendering.',
      'Switch visual presets (Signal Flow / Blueprint / Editorial), click any node for Focus Lens, and export SVG, PNG, HTML, or JSON locally.',
    ],
    faqs: [
      {
        q: 'Is this compatible with Archify JSON diagrams generated by AI coding agents?',
        a: 'Yes. You can paste or import .architecture.json, .erd.json, .class.json, .sequence.json, .lifecycle.json, or .workflow.json files directly into the JSON-IR tab.',
      },
      {
        q: 'Does it support UML Class, Sequence, and MCD/MLD Database ERD conception?',
        a: 'Yes. All six software conception models are built in with starter templates and instant SVG/PNG/HTML export.',
      },
      {
        q: 'Are my proprietary architecture diagrams uploaded anywhere?',
        a: 'No. Rendering, layout, and exports run 100% client-side in your browser with zero uploads.',
      },
    ],
  },
  'ui-design-studio': {
    title: 'Free Online UI/UX Design & Prototyping Studio (Figma / FigCraft WASM) — Local Browser Editor',
    description:
      'Open, design, and prototype UI/UX interfaces with frames, auto-layout, components, variables, vector networks, and .fig / .sketch / .figcraft support running 100% locally via WebAssembly.',
    keywords: [
      'free online figma alternative browser',
      'open fig file locally wasm',
      'ui ux design studio no sign up',
      'figcraft webassembly design tool',
    ],
    highlights: [
      'Powered by custom AIHubTools-themed FigCraft WebAssembly: frames, auto-layout, components, design variables, vector pen/booleans, and interactive prototyping.',
      'Opens and saves .figcraft and imports real Figma (.fig) and Sketch (.sketch) files directly in your browser.',
      'Exports production SVG, PNG, PDF, and CSS/design tokens locally with zero cloud lock-in or sign-up.',
    ],
    steps: [
      'The FigCraft WebAssembly canvas opens immediately—create frames, shapes, text, and auto-layout components.',
      'Click "Open file" in the top toolbar to open an existing .fig, .sketch, or .figcraft design file locally.',
      'Export selected frames to PNG, SVG, PDF, or save your .figcraft project directly to your device.',
    ],
    faqs: [
      {
        q: 'Can I open Figma (.fig) or Sketch (.sketch) files locally?',
        a: 'Yes. FigCraft parses .fig and .sketch containers locally in WebAssembly without uploading your designs to any server.',
      },
      {
        q: 'Does it require an account or cloud subscription?',
        a: 'No. Everything runs locally in your browser via WebAssembly with zero sign-up and no file limits.',
      },
      {
        q: 'What export formats are supported?',
        a: 'You can save native .figcraft files and export frames or layers to PNG, SVG, and PDF directly on your device.',
      },
    ],
  },
  'image-watermark-remover': {
    title: 'Free Image Watermark & Object Remover — Brush Erase Locally',
    description:
      'Erase watermarks, date stamps, logos, or unwanted objects from PNG, JPG, and WebP photos using a local brush inpainting canvas. Zero uploads, zero sign-up.',
    keywords: [
      'remove watermark from image free',
      'erase object from photo online',
      'local watermark remover browser',
      'remove date stamp from photo',
    ],
    highlights: [
      'Interactive brush canvas with adjustable brush size, paste support (Cmd/Ctrl+V), and unlimited undo steps.',
      'Multi-pass local boundary-diffusion inpainting fills erased regions cleanly on your device.',
      'Built-in Compare Original button and clean PNG, JPG, or WebP export with zero watermarks.',
    ],
    steps: [
      'Open a photo, paste a screenshot, or click "Try sample photo".',
      'Adjust the brush size and paint over the watermark, date stamp, or unwanted object.',
      'Click "Remove Watermark", refine if needed, and download your clean image.',
    ],
    faqs: [
      {
        q: 'Are my photos uploaded to an AI server to remove watermarks?',
        a: 'No. All brush masking and pixel inpainting run 100% inside your browser canvas.',
      },
      {
        q: 'Can I undo or compare before and after?',
        a: 'Yes. Click Undo to step back anytime or press Compare Original to inspect the difference.',
      },
    ],
  },
  'heic-to-jpg': {
    title: 'Free HEIC to JPG Converter — Convert iPhone Photos Locally',
    description:
      'Convert iPhone HEIC and HEIF photos to standard JPG or PNG images directly in your browser with batch support, quality control, and zero server uploads.',
    keywords: [
      'heic to jpg free',
      'convert iphone heic photo online',
      'heif to jpeg local browser',
      'batch heic converter free',
    ],
    highlights: [
      'Decodes Apple HEIC/HEIF photos locally on Chrome, Firefox, Edge, and Safari using WebAssembly.',
      'Batch convert multiple iPhone photos at once with adjustable JPG quality or lossless PNG output.',
      '100% private — your personal photos never leave your phone or computer.',
    ],
    steps: [
      'Drop one or more .heic or .heif files from your iPhone or Mac.',
      'Select JPG or PNG and adjust output quality if desired.',
      'Click Convert to download your ready-to-share images immediately.',
    ],
    faqs: [
      {
        q: 'Does HEIC to JPG work on Windows Chrome and Firefox?',
        a: 'Yes. It includes a local browser HEIC decoder so it works across Chrome, Firefox, Edge, and Safari.',
      },
      {
        q: 'Is there a limit on how many iPhone photos I can convert?',
        a: 'No daily limits, no accounts, and no watermarks.',
      },
    ],
  },
  'pdf-to-markdown': {
    title: 'Free PDF to Markdown Converter — Clean Headings & Text for AI & Notion',
    description:
      'Convert PDF documents into structured Markdown (.md) with automatic H1–H3 heading detection, bullet lists, and page breaks locally in your browser.',
    keywords: [
      'pdf to markdown free',
      'convert pdf to md for chatgpt',
      'pdf to obsidian markdown',
      'local pdf to markdown converter',
    ],
    highlights: [
      'Detects document headings (#, ##, ###) by relative font size and rebuilds clean paragraphs.',
      'Optional page-break dividers (---) and instant copy or .md file download.',
      'Ideal for feeding PDFs into ChatGPT, Claude, Notion, or Obsidian without uploading private docs.',
    ],
    steps: [
      'Drop any text-based PDF into the converter.',
      'Optionally specify a page range or toggle --- page dividers.',
      'Click Convert to copy clean Markdown or download the .md file.',
    ],
    faqs: [
      {
        q: 'Does PDF to Markdown preserve headings and bullet lists?',
        a: 'Yes. It analyzes font sizes and line spacing to detect headings, bullets, and paragraph breaks automatically.',
      },
      {
        q: 'What if my PDF is a scanned image?',
        a: 'Use OCR Studio first to extract text from scanned pages, which also exports directly to Markdown.',
      },
    ],
  },
  'pdf-to-excel': {
    title: 'Free PDF to Excel (.xlsx) & CSV Table Extractor — Local Browser Tool',
    description:
      'Extract tables and rows from PDF files directly into editable Microsoft Excel (.xlsx) and CSV spreadsheets locally in your browser with zero uploads.',
    keywords: [
      'pdf to excel free',
      'extract tables from pdf to xlsx',
      'pdf to csv local browser',
      'convert bank statement pdf to excel locally',
    ],
    highlights: [
      'Clusters PDF text coordinates into aligned rows and columns automatically.',
      'Exports both a real multi-sheet Excel (.xlsx) workbook and a clean CSV file.',
      '100% client-side — ideal for sensitive bank statements, invoices, and financial reports.',
    ],
    steps: [
      'Drop your PDF containing tabular data (invoices, reports, statements).',
      'Choose specific pages if needed and click Convert.',
      'Download the extracted Excel (.xlsx) or CSV file immediately.',
    ],
    faqs: [
      {
        q: 'Is it safe to convert bank statements or financial PDFs here?',
        a: 'Yes. Extraction runs strictly inside your browser memory with zero network uploads.',
      },
      {
        q: 'Does it create a separate sheet for each PDF page?',
        a: 'Yes. Multi-page PDFs produce cleanly named sheets (Page 1, Page 2, etc.) inside the .xlsx file.',
      },
    ],
  },
  'xlsx-to-pdf': {
    title: 'Free Excel (.xlsx) & CSV to PDF Converter — Printable Tables Locally',
    description:
      'Convert Microsoft Excel (.xlsx) workbooks and CSV spreadsheets into clean, printable PDF tables with paper size, landscape orientation, and margin controls.',
    keywords: [
      'xlsx to pdf free',
      'excel to pdf converter locally',
      'csv to pdf table',
      'convert spreadsheet to pdf no upload',
    ],
    highlights: [
      'Reads multi-sheet .xlsx workbooks and CSV files locally with live formula evaluation.',
      'Customize A4/Letter paper size, landscape orientation, margins, and font size with live preview.',
      'Zero cloud uploads — keep private spreadsheets completely offline.',
    ],
    steps: [
      'Choose an Excel (.xlsx) or CSV file from your device.',
      'Select Landscape or Portrait, adjust paper size and margins, and click Preview.',
      'Click Print / Save PDF to save a crisp vector PDF.',
    ],
    faqs: [
      {
        q: 'Does Excel to PDF evaluate formulas like SUM before converting?',
        a: 'Yes. Standard formulas are evaluated locally so the exported PDF displays the calculated values.',
      },
    ],
  },
  'code-editor': {
    title: 'AI Code Editor (VS Code) — Free Browser IDE with DeepSeek & GLM Copilot',
    description:
      'Write, format, preview, and debug multi-file projects in a local VS Code Monaco browser IDE with free DeepSeek V3.2 / R1 and GLM-4.7 AI Copilot, live HTML/JS preview, and ZIP export.',
    keywords: [
      'online vs code editor free',
      'browser ide monaco editor',
      'free deepseek code assistant',
      'free glm coding copilot',
      'online html css js typescript editor',
      'ai code editor browser no login',
    ],
    highlights: [
      'Powered by Microsoft Monaco Editor (the official VS Code core), self-hosted locally with IntelliSense, minimap, multi-tabs, and Command Palette (F1).',
      'Built-in free AI Code Copilot powered by DeepSeek V3.2 / R1 and GLM-4.7 (via NVIDIA NIM) plus optional OpenRouter BYOK.',
      'Multi-file Workspace Explorer, project-wide search, sandboxed Live HTML/CSS/JS Preview, Console output, and 1-click ZIP export.',
    ],
    steps: [
      'Open directly into the starter workspace or switch between Web App, TypeScript Service, and Python Pipeline templates.',
      'Edit files with full VS Code shortcuts, click Run to test in the sandboxed Live Preview & Console, or ask DeepSeek / GLM Copilot to explain, fix, refactor, or write tests.',
      'Apply AI-generated code directly into your file with 1 click (with full Ctrl/Cmd+Z undo) and export the whole project as a ZIP archive.',
    ],
    faqs: [
      {
        q: 'Which VS Code engine powers this browser IDE?',
        a: 'It runs Microsoft Monaco Editor—the exact editor engine behind Visual Studio Code—self-hosted directly on AIHubTools for fast, zero-CDN performance.',
      },
      {
        q: 'Which free AI models are available in the Code Copilot?',
        a: 'You can switch between DeepSeek (V3.2 / R1) and GLM-4.7 for free through our rate-limited NVIDIA NIM gateway, or optionally enter your own free OpenRouter API key in Settings.',
      },
      {
        q: 'Where are my project files saved?',
        a: 'Your workspace files stay locally in your browser storage and can be exported anytime as a .zip file with zero account required.',
      },
    ],
  },
  'pdf-watermark-remover': {
    title: 'Free PDF Watermark Remover — Strip Text Overlays & Clean Scans Locally',
    description:
      'Remove text, vector, or faint background watermarks from PDF files locally in your browser using Smart Layer Strip or Clean-Scan mode with zero uploads.',
    keywords: [
      'remove watermark from pdf free',
      'pdf watermark remover local',
      'clean pdf background stamp',
      'strip draft watermark pdf',
    ],
    highlights: [
      'Smart Mode strips watermark annotations and matching text overlays while keeping selectable PDF text.',
      'Clean-Scan Mode washes out flattened light-gray or tinted background watermarks while keeping dark ink sharp.',
      'Processes everything locally in your browser so confidential PDFs stay private.',
    ],
    steps: [
      'Drop your watermarked PDF into the workspace.',
      'Choose Smart mode (optionally enter the watermark text) or Clean-Scan mode for flattened watermarks.',
      'Click Process to download your cleaned PDF.',
    ],
    faqs: [
      {
        q: 'When should I use Smart mode vs Clean-Scan mode?',
        a: 'Start with Smart mode to keep crisp selectable text. If the watermark is flattened into the page image, switch to Clean-Scan mode.',
      },
    ],
  },
}

export const FLAGSHIP_KIT_SLUGS = new Set(Object.keys(FLAGSHIP_KIT_SEO))

export function kitSchemaCategory(category: string): string {
  switch (category) {
    case 'design':
    case 'images':
      return 'DesignApplication'
    case 'developer':
    case 'data':
      return 'DeveloperApplication'
    case 'business':
      return 'BusinessApplication'
    case 'media':
      return 'MultimediaApplication'
    case 'security':
      return 'SecurityApplication'
    default:
      return 'UtilitiesApplication'
  }
}
