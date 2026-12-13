# Meeting Studio

[Meeting Studio](/kits/media/meeting-studio) is a Media Kit. The English workspace supports an Arabic interface in Settings and automatically determines text direction for individual transcript lines. The three entry points start a recording, import audio or timed subtitles, and analyze pasted text.

## Using the workspace

- Choose the microphone, spoken language and Whisper model in Settings or the recording dialog. Get consent first. System audio requires selecting a source with audio sharing enabled. Only audio goes into the recording. Stop the recording before closing the tab or leaving the workspace.
- Import an audio file supported by the browser, TXT, Markdown, SRT or WebVTT. Paste one speaker turn per line. The optional prefix `[hh:mm:ss] Name:` preserves the speaker label and start time.
- Edit the speaker and text fields directly. Playback and bookmarks seek within saved audio. The local analysis ranks transcript sentences and uses English, French and Arabic language patterns for tasks and decisions. It preserves explicit owners and deadlines in the source sentence. Review these selections and any automatically transcribed names and dates.
- The footer name field renames the meeting. History reopens a meeting including its transcript, saved recording, bookmarks, checked tasks and analysis. Delete one item or clear the meeting history after confirmation.
- Download the recording or plain transcript from the left panel. Use the footer for Markdown, Word (DOCX), PDF, JSON, SRT or WebVTT. JSON excludes binary audio. Subtitle export requires ordered start times and valid end times.

## Architecture and dependencies

The UI loads dynamically in `KitToolFrame`. The existing `KitsShell`, Liquid Glass controls, icons, theme, sidebar, account actions and metadata are reused. Scoped styles are in `components/kits/meeting/meeting.module.css`.

The workflow draws on the recording, transcript and review features of [call.md](https://github.com/video-db/call.md). Its [manifest](https://github.com/video-db/call.md/blob/main/package.json) declares MIT and includes native desktop, VideoDB, OpenAI and SQLite dependencies. This implementation uses browser APIs and contains no upstream application code.

- `recorder.ts` uses MediaRecorder and Web Audio to mix the microphone with optional shared audio. An analyser feeds the waveform. `samples.js` runs in an AudioWorklet and produces 16 kHz mono blocks. Recordings stop at 60 minutes or approximately 48 MB of encoded data. Blocked permissions and missing audio sources leave file import available.
- `transcription.ts` loads a dedicated `whisper.js` worker only when needed. The new direct dependency is @huggingface/transformers 3.8.1. Preparation copies its browser build, license and ONNX WASM assets into the existing Kits assets directory. Quantized, single-thread CPU inference avoids a WebGPU requirement and cross-origin isolation changes. The model is fetched from Hugging Face on first use and cached when possible. [Tiny](https://huggingface.co/Xenova/whisper-tiny/tree/main/onnx) uses about 41 MB of quantized weights and [Base](https://huggingface.co/Xenova/whisper-base/tree/main/onnx) about 77 MB. The runtime adds about 22 MB of uncompressed same-origin JS and WASM.
- Live processing uses 12-second blocks with at most ten queued blocks. Overload stops transcription and retains the recording. File processing sends one 24-second block at a time. Browser decoding still needs memory for the decoded file. Cancel terminates inference. A decoder already running may finish before the browser releases memory. Each transcript import is limited to 120,000 characters and 2,000 lines.
- `model.ts` computes metrics. Participants count distinct complete labels. Talk time uses the labels You, Me, Moi, أنا or أنت and divides those timed spans by all timed speech. Pace divides words by timed speech minutes. Overlapping or incomplete spans disable timing statistics. Questions count explicit question marks, including Arabic. Duration requires an actual recording or audio file. Missing measurements show Unavailable. Whisper has no automatic identity detection or voice diarization here.
- `history.ts` keeps lightweight listings and full meetings in separate IndexedDB stores. The browser profile is the privacy boundary. Anyone with access to it can read the history. Storage limits, private browsing or clearing site data can remove saved history. Export important data separately.
- `export.ts` uses the existing fflate, jsPDF and local fonts. Only Kits' media policy permits same-origin blob playback. No additional camera or microphone permissions are granted.

## Optional AI analysis and cost

Local processing requires no model API, cloud database write or subscription. The site still serves static assets. For 1,000 uncached loads the inference runtime represents roughly 22 GB before compression. Model downloads come from Hugging Face, which can see ordinary network metadata. No audio is sent for inference.

The NVIDIA option requires confirmation for each analysis and a signed-in session. It sends only transcript sentences with speaker labels. The server uses the existing NVIDIA configuration, bot and origin checks, chat lock, IP and device quotas, concurrency leases and global AI budgets. It returns validated sentence IDs. Provider errors leave local analysis available. There are no automatic retries or provider calls during recording.

| Setting | Default | Upper bound |
| --- | ---: | ---: |
| `MEETING_DAILY_LIMIT` per IP and device | 5 | 50 |
| `MEETING_MAX_TOKENS` output per request | 600 | 1,200 |
| Input sentences | 350 | 350 |
| Input characters | 16,000 | 16,000 |

A confirmed cloud analysis can use one server function, quota store operations and at most one model request. Cost depends on the configured model, consumed tokens and the site's existing provider plans. Local analysis stays available without those credentials. The API does not log or store transcript content.

## Validation

Run `pnpm test:meeting`, `pnpm test:kits`, `pnpm test:kits-parity`, `pnpm lint`, `pnpm typecheck` and `pnpm build`. The meeting suite covers timed and untimed transcripts, metrics, multilingual extraction, document exports, consent, quota handling, malformed provider responses, simulated recording and worker cleanup. Device permission prompts, system audio availability, codec support and transcription quality still vary by browser and hardware.
