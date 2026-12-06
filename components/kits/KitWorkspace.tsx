/* eslint-disable @next/next/no-img-element -- Blob previews stay on the user's device. */
'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import type { Kit, KitField, KitInput, KitResult } from '@/lib/kits/types'
import {
  acceptsFiles,
  fileAccept,
  inputLabel,
  KIT_NOTES,
  workspaceFields,
} from '@/lib/kits/workspace-config'
import { RECENT_KITS, readKitList, saveKitList } from '@/lib/kits/preferences'
import { takeKitFiles, validateKitFiles } from '@/lib/kits/file-handoff'
import styles from './kits.module.css'
import { KitClock, KitRecorder } from './KitInteractive'

const PDFPreview = dynamic(() => import('./PDFPreview'), {
  ssr: false,
  loading: () => <p className="p-6 text-sm text-muted-foreground">Loading PDF preview…</p>,
})
const noText = new Set(
  'image-metadata image-dimensions color-extractor image-palette exif-viewer exif-remover image-to-base64 file-hash encrypt-file decrypt-file password-generator passphrase-generator random-string secret-generator random-hex random-base64 pin-generator key-pair-generator rsa-key-generator ssh-key-generator browser-info http-headers-reference git-commands ascii-table regex-library font-inspector qr-scanner'.split(
    ' ',
  ),
)
const calculatorText = new Set(
  'scientific-calculator scientific-calculator-pro average-calculator statistics-calculator standard-deviation percentile-calculator weighted-average random-picker'.split(
    ' ',
  ),
)
function showText(kit: Kit) {
  if (noText.has(kit.slug)) return false
  if (kit.engine === 'calculator') return calculatorText.has(kit.slug)
  if (['files', 'media'].includes(kit.engine)) return kit.slug === 'dtmf-generator'
  if (kit.engine === 'image') return kit.slug === 'text-favicon'
  if (kit.engine === 'pdf')
    return ['text-to-pdf', 'markdown-to-pdf', 'html-to-pdf'].includes(kit.slug)
  return true
}
function sample(kit: Kit) {
  if (kit.engine === 'document') return 'Website design | 1 | 250\nDevelopment | 4 | 50'
  if (kit.engine === 'data')
    return /csv|tsv/.test(kit.slug)
      ? 'name,quantity,price\nAmina,3,25\nOmar,2,40'
      : '{\n  "name": "AIHubTools",\n  "tools": ["images", "pdf", "code"]\n}'
  if (kit.slug === 'weighted-average') return '10, 20, 30'
  if (kit.engine === 'calculator')
    return kit.slug.includes('scientific') ? 'sqrt(144) + 2^3' : '10, 20, 30, 40, 50'
  if (kit.slug === 'http-client') return 'https://example.com/api'
  return 'Enter your content here…'
}
function Field({
  field,
  value,
  onChange,
  disabled,
}: {
  field: KitField
  value: string
  onChange: (value: string) => void
  disabled: boolean
}) {
  const id = 'kit-option-' + field.key
  return (
    <label
      htmlFor={id}
      className={
        field.type === 'checkbox'
          ? 'flex items-center gap-2 text-xs'
          : 'block text-xs font-medium text-muted-foreground'
      }
    >
      {field.type !== 'checkbox' && <span className="mb-1.5 block">{field.label}</span>}
      {field.type === 'select' ? (
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className="input h-10 w-full text-sm"
        >
          {field.choices!.map((v) => (
            <option key={v} value={v}>
              {v === '\t' ? 'Tab' : v}
            </option>
          ))}
        </select>
      ) : field.type === 'textarea' ? (
        <textarea
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className="input min-h-20 w-full text-sm"
        />
      ) : (
        <input
          id={id}
          type={field.type}
          checked={field.type === 'checkbox' ? value === 'true' : undefined}
          value={value}
          min={field.min}
          max={field.max}
          step={field.step ?? (field.type === 'number' ? 'any' : undefined)}
          autoComplete={field.type === 'password' ? 'off' : undefined}
          onChange={(e) =>
            onChange(field.type === 'checkbox' ? String(e.target.checked) : e.target.value)
          }
          disabled={disabled}
          className={
            field.type === 'checkbox'
              ? 'h-4 w-4 accent-orange-500'
              : field.type === 'color'
                ? 'liquid-glass-control h-10 w-full cursor-pointer rounded-lg p-1'
                : 'input h-10 w-full text-sm'
          }
        />
      )}
      {field.type === 'checkbox' && field.label}
      {field.hint && <span className="mt-1 block text-[11px]">{field.hint}</span>}
    </label>
  )
}

export function KitWorkspace({ kit }: { kit: Kit }) {
  const fields = useMemo(() => workspaceFields(kit), [kit])
  const initialOptions = useMemo(
    () => Object.fromEntries(fields.map((f) => [f.key, f.value])),
    [fields],
  )
  const [text, setText] = useState(''),
    [secondary, setSecondary] = useState(''),
    [options, setOptions] = useState(initialOptions),
    [files, setFiles] = useState<File[]>([]),
    [result, setResult] = useState<KitResult | null>(null),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState(''),
    [error, setError] = useState(''),
    [copied, setCopied] = useState(false),
    [dragging, setDragging] = useState(false),
    [keyEvent, setKeyEvent] = useState('')
  const picker = useRef<HTMLInputElement | null>(null),
    abortRef = useRef<AbortController | null>(null)
  const urls = useMemo(
    () => (result?.files || []).map((f) => URL.createObjectURL(f.blob)),
    [result],
  )
  useEffect(() => () => urls.forEach((url) => URL.revokeObjectURL(url)), [urls])
  useEffect(() => () => abortRef.current?.abort(), [])
  useEffect(() => {
    try {
      saveKitList(
        RECENT_KITS,
        [kit.slug, ...readKitList(RECENT_KITS).filter((s) => s !== kit.slug)].slice(0, 24),
      )
    } catch {
      /* Optional local history. */
    }
  }, [kit.slug])
  useEffect(() => {
    const incoming = takeKitFiles(kit.slug)
    if (incoming.length) setFiles(incoming)
  }, [kit.slug])
  const secondaryInput =
    /diff|compare|weighted-average|ip-range-to-cidr|http-client|fetch-generator|axios-generator|curl-generator|httpie-generator|font-pairing|css-playground|csv-sort-filter|pdf-header-footer/.test(
      kit.slug,
    )
  function choose(next: File[]) {
    const message = validateKitFiles(next)
    if (message) {
      setError(message)
      return
    }
    setFiles(next)
    setResult(null)
    setError('')
  }
  async function run(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setProgress('Processing on your device…')
    setResult(null)
    const controller = new AbortController()
    abortRef.current = controller
    const timer = setTimeout(() => controller.abort(), 240000)
    try {
      const { runKit } = await import('@/lib/kits/runtime')
      const input: KitInput = { text, secondary, options, files }
      const output = await runKit(kit, input, {
        signal: controller.signal,
        progress: (message) => {
          if (!controller.signal.aborted) setProgress(message)
        },
      })
      if (!controller.signal.aborted) setResult(output)
    } catch (e) {
      setError(
        controller.signal.aborted
          ? 'Processing cancelled. You can adjust the input and try again.'
          : e instanceof Error
            ? e.message
            : 'This input could not be processed.',
      )
    } finally {
      clearTimeout(timer)
      abortRef.current = null
      setBusy(false)
      setProgress('')
    }
  }
  async function downloadBundle() {
    if (!result?.files) return
    try {
      const { zipFiles } = await import('@/lib/kits/engines/files')
      const blob = await zipFiles(result.files),
        url = URL.createObjectURL(blob),
        a = document.createElement('a')
      a.href = url
      a.download = `${kit.slug}.zip`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  if (kit.engine === 'clock') return <KitClock kit={kit} />
  if (kit.engine === 'recorder') return <KitRecorder kit={kit} />
  if (kit.slug === 'keyboard-tester')
    return (
      <section className="liquid-glass-card rounded-2xl p-8">
        <p className="mb-5 text-sm text-muted-foreground">
          Focus the field below and press a key to inspect its browser event.
        </p>
        <input
          aria-label="Keyboard tester"
          placeholder="Click here, then press a key"
          className="input w-full"
          onKeyDown={(event) => {
            setKeyEvent(
              JSON.stringify(
                {
                  key: event.key,
                  code: event.code,
                  alt: event.altKey,
                  control: event.ctrlKey,
                  meta: event.metaKey,
                  shift: event.shiftKey,
                  repeat: event.repeat,
                  location: event.location,
                },
                null,
                2,
              ),
            )
          }}
        />
        <pre className="mt-6 overflow-auto text-sm">{keyEvent || 'Waiting for a key…'}</pre>
      </section>
    )
  const previewIndex =
    result?.files?.findIndex((f) =>
      f.blob.type.startsWith(
        result.preview === 'audio' ? 'audio/' : result.preview === 'video' ? 'video/' : 'image/',
      ),
    ) ?? -1
  const pdfIndex = result?.files?.findIndex((f) => f.blob.type === 'application/pdf') ?? -1
  const fileFirst = acceptsFiles(kit) && !showText(kit) && files.length === 0
  const filePicker = (
    <input
      ref={picker}
      type="file"
      multiple
      accept={fileAccept(kit)}
      onChange={(e) => {
        if (e.target.files?.length) choose(Array.from(e.target.files))
        e.target.value = ''
      }}
      disabled={busy}
      className="sr-only"
      id="kit-files"
      aria-label="Choose workspace files"
    />
  )
  return (
    <>
      {filePicker}
      {KIT_NOTES[kit.slug] && (
        <p className="mb-5 rounded-xl bg-secondary/60 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
          {KIT_NOTES[kit.slug]}
        </p>
      )}
      {fileFirst ? (
        <section className={`liquid-glass-card ${styles.surface} rounded-2xl p-4 sm:p-6`}>
          <div
            className={`${styles.fileStage} ${dragging ? styles.dragging : ''}`}
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              choose(Array.from(e.dataTransfer.files))
            }}
            onPaste={(e) => {
              if (e.clipboardData.files.length) {
                e.preventDefault()
                choose(Array.from(e.clipboardData.files))
              }
            }}
            tabIndex={0}
          >
            <span className="liquid-glass-control mb-6 flex h-20 w-20 items-center justify-center rounded-3xl text-brand-orange">
              <FacetedGlyph
                kind={
                  kit.engine === 'image'
                    ? 'image-plus'
                    : kit.engine === 'pdf'
                      ? 'file'
                      : kit.engine === 'media'
                        ? 'activity'
                        : 'folder'
                }
                size={35}
              />
            </span>
            <h2 className="font-heading text-xl font-bold tracking-tight sm:text-2xl">
              {kit.engine === 'image'
                ? 'Drop an image to get started'
                : kit.engine === 'pdf'
                  ? 'Drop your document here'
                  : 'Drop your files here'}
            </h2>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted-foreground">
              Open a file to start working in {kit.name}. Everything is processed on your device.
            </p>
            <button
              type="button"
              onClick={() => picker.current?.click()}
              className="liquid-glass-btn-accent mt-6 inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold"
            >
              <FacetedGlyph kind="plus" size={14} />
              Choose files
            </button>
            <p className="mt-5 text-[11px] text-muted-foreground">
              Drag & drop · Up to 100 files · 128 MB combined
            </p>
            {error && (
              <p role="alert" className="mt-4 text-sm text-red-600 dark:text-red-400">
                {error}
              </p>
            )}
          </div>
        </section>
      ) : (
        <div className={styles.workspace}>
          <form
            onSubmit={run}
            className={`liquid-glass-card ${styles.surface} rounded-2xl p-5 sm:p-6`}
          >
            <h2 className="mb-5 flex items-center gap-2 text-sm font-semibold">
              <FacetedGlyph kind="sliders" size={16} /> Workspace
            </h2>
            {acceptsFiles(kit) && (
              <div className="mb-5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => picker.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault()
                    setDragging(true)
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault()
                    setDragging(false)
                    if (!busy) choose(Array.from(e.dataTransfer.files))
                  }}
                  className={`flex min-h-36 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-5 text-center transition-colors ${dragging ? 'border-brand-orange bg-brand-orange/10' : 'border-border bg-background/30 hover:border-brand-orange/60'}`}
                >
                  <FacetedGlyph kind="attachment" size={24} />
                  <span className="text-sm font-semibold">
                    {files.length
                      ? `${files.length} ${files.length === 1 ? 'file' : 'files'} selected`
                      : 'Choose files or drop them here'}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    Up to 100 files · 128 MB combined · Processed on your device
                  </span>
                </button>
                {files.length > 0 && (
                  <div className="mt-3 flex items-start justify-between gap-3">
                    <p className="break-all text-xs text-muted-foreground">
                      {files
                        .slice(0, 4)
                        .map((f) => f.name)
                        .join(', ')}
                      {files.length > 4 ? ` +${files.length - 4} more` : ''}
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setFiles([])
                        if (picker.current) picker.current.value = ''
                      }}
                      className="shrink-0 text-xs text-brand-orange"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>
            )}
            {showText(kit) && (
              <label className="mb-5 block text-xs font-medium text-muted-foreground">
                {inputLabel(kit)}
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  disabled={busy}
                  spellCheck={false}
                  placeholder={sample(kit)}
                  className="input mt-2 min-h-48 w-full resize-y font-mono text-sm leading-relaxed"
                />
              </label>
            )}
            {secondaryInput && (
              <label className="mb-5 block text-xs font-medium text-muted-foreground">
                {kit.slug === 'weighted-average'
                  ? 'Weights (one per value)'
                  : kit.slug === 'http-client'
                    ? 'Request body (optional)'
                    : kit.slug === 'csv-sort-filter'
                      ? 'Keep rows containing (optional)'
                      : 'Second input / comparison'}
                <textarea
                  value={secondary}
                  onChange={(e) => setSecondary(e.target.value)}
                  disabled={busy}
                  spellCheck={false}
                  className="input mt-2 min-h-28 w-full resize-y font-mono text-sm"
                />
              </label>
            )}
            {fields.length > 0 && (
              <div className="mb-6 grid gap-4 sm:grid-cols-2">
                {fields.map((f) => (
                  <Field
                    key={f.key}
                    field={f}
                    value={options[f.key] ?? f.value}
                    disabled={busy}
                    onChange={(value) => setOptions((o) => ({ ...o, [f.key]: value }))}
                  />
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={busy}
                className="liquid-glass-btn-accent flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold disabled:cursor-wait disabled:opacity-60"
              >
                <FacetedGlyph
                  kind={busy ? 'spinner' : 'wrench'}
                  size={16}
                  className={busy ? 'animate-spin' : ''}
                />
                {busy ? 'Processing…' : kit.slug === 'http-client' ? 'Send request' : 'Run kit'}
              </button>
              {busy ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="liquid-glass-btn rounded-full px-5 py-3 text-sm"
                >
                  Cancel
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setText('')
                    setSecondary('')
                    setFiles([])
                    setOptions(initialOptions)
                    setResult(null)
                    setError('')
                    if (picker.current) picker.current.value = ''
                  }}
                  className="px-2 py-2 text-xs text-muted-foreground hover:text-foreground"
                >
                  Reset
                </button>
              )}
            </div>
            {busy && (
              <p role="status" className="mt-4 text-xs text-muted-foreground">
                {progress}
              </p>
            )}
            {error && (
              <p
                role="alert"
                className="mt-4 whitespace-pre-wrap break-words text-sm text-red-600 dark:text-red-400"
              >
                {error}
              </p>
            )}
          </form>
          <section
            aria-label="Kit result"
            className={`liquid-glass-card ${styles.surface} min-w-0 rounded-2xl p-5 sm:p-6`}
          >
            <h2 className="mb-5 flex items-center gap-2 text-sm font-semibold">
              <FacetedGlyph kind="check-circle" size={16} /> Result
            </h2>
            {!result && (
              <div className="flex min-h-60 flex-col items-center justify-center gap-3 px-3 text-center">
                <span className="liquid-glass-control flex h-14 w-14 items-center justify-center rounded-2xl">
                  <FacetedGlyph kind={busy ? 'activity' : 'file'} size={25} />
                </span>
                <p className="text-sm font-medium">
                  {busy ? 'Working on your device' : 'Your result will appear here'}
                </p>
                <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
                  {busy ? progress : 'Add your input, adjust the settings and run the kit.'}
                </p>
              </div>
            )}
            {result && (
              <>
                {previewIndex >= 0 &&
                  (result.preview === 'audio' ? (
                    <audio controls src={urls[previewIndex]} className="mb-5 w-full" />
                  ) : result.preview === 'video' ? (
                    <video
                      controls
                      playsInline
                      src={urls[previewIndex]}
                      className="mb-5 max-h-96 w-full rounded-xl"
                    />
                  ) : (
                    <img
                      src={urls[previewIndex]}
                      alt={`${kit.name} result`}
                      className="mb-5 max-h-[480px] w-full rounded-xl bg-background/40 object-contain"
                    />
                  ))}
                {pdfIndex >= 0 && result.files?.[pdfIndex] && (
                  <PDFPreview file={result.files[pdfIndex]!.blob} />
                )}
                {result.html && (
                  <iframe
                    title={`${kit.name} preview`}
                    sandbox={
                      kit.slug === 'javascript-playground' || kit.slug === 'html-playground'
                        ? 'allow-scripts'
                        : ''
                    }
                    srcDoc={`<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:"><style>body{margin:0;color:#172033;font-family:system-ui;overflow-wrap:anywhere}</style>${result.html}`}
                    className="mb-5 h-72 w-full rounded-xl border border-border bg-white"
                  />
                )}
                {result.markdown && (
                  <div className="mb-5 max-h-[480px] space-y-3 overflow-auto rounded-xl bg-background/50 p-4 text-sm [&_h1]:text-2xl [&_h2]:text-xl [&_pre]:overflow-auto [&_pre]:bg-secondary [&_pre]:p-3 [&_a]:text-brand-orange">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{result.markdown}</ReactMarkdown>
                  </div>
                )}
                {result.text !== undefined && (
                  <>
                    <pre className="max-h-[480px] overflow-auto whitespace-pre-wrap break-words rounded-xl bg-background/50 p-4 font-mono text-xs leading-relaxed">
                      {result.text || 'No matches found.'}
                    </pre>
                    <div className="mt-3 flex gap-3">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(result.text || '')
                            setCopied(true)
                            setTimeout(() => setCopied(false), 2000)
                          } catch {
                            setError(
                              'Clipboard access is unavailable. Select and copy the result manually.',
                            )
                          }
                        }}
                        className="liquid-glass-btn flex items-center gap-2 rounded-full px-4 py-2 text-xs"
                      >
                        <FacetedGlyph kind={copied ? 'check' : 'copy'} size={13} />
                        {copied ? 'Copied' : 'Copy result'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const url = URL.createObjectURL(
                            new Blob([result.text || ''], { type: 'text/plain;charset=utf-8' }),
                          )
                          const a = document.createElement('a')
                          a.href = url
                          a.download = kit.slug + '.txt'
                          a.click()
                          setTimeout(() => URL.revokeObjectURL(url), 1000)
                        }}
                        className="liquid-glass-btn rounded-full px-4 py-2 text-xs"
                      >
                        Download text
                      </button>
                    </div>
                  </>
                )}
                {result.files && result.files.length > 0 && (
                  <div className="mt-5 space-y-2">
                    {result.files.slice(0, 12).map((file, n) => (
                      <a
                        key={n}
                        href={urls[n]}
                        download={file.name}
                        className="liquid-glass-btn flex items-center gap-2 rounded-xl px-4 py-3 text-xs"
                      >
                        <FacetedGlyph kind="download" size={15} />
                        <span className="min-w-0 flex-1 truncate">{file.name}</span>
                        <span className="shrink-0 text-[10px] text-muted-foreground">
                          {(file.blob.size / 1024).toFixed(1)} KB
                        </span>
                      </a>
                    ))}
                    {result.files.length > 1 && (
                      <button
                        onClick={downloadBundle}
                        className="liquid-glass-btn-accent mt-2 flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-semibold"
                      >
                        <FacetedGlyph kind="folder" size={15} /> Download all {result.files.length}{' '}
                        files as ZIP
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}
      {kit.engine === 'media' && (
        <p className="mt-5 text-[11px] text-muted-foreground">
          Media engine: FFmpeg ·{' '}
          <a
            href="https://github.com/ffmpegwasm/ffmpeg.wasm#license"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2"
          >
            License and source
          </a>
        </p>
      )}
    </>
  )
}
