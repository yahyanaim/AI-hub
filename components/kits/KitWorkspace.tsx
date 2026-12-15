/* eslint-disable @next/next/no-img-element -- Blob previews stay on the user's device. */
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import dynamic from 'next/dynamic'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import type { Kit, KitField, KitInput, KitResult } from '@/lib/kits/types'
import {
  acceptsFiles,
  fileAccept,
  inputLabel,
  KIT_NOTES,
  updateKitOption,
  workspaceFields,
} from '@/lib/kits/workspace-config'
import { takeKitFiles, validateKitFiles } from '@/lib/kits/file-handoff'
import styles from './workbench.module.css'
import { cn } from '@/lib/utils'
import { workbenchAction, workbenchControls, workbenchProfile } from '@/lib/kits/workbench'
import { KitPDFPreview, KitResultView } from './KitResultView'
import { DocumentItemsEditor } from './document-tools/DocumentItemsEditor'
import { KitClock, KitRecorder } from './KitInteractive'
import { JellyDropStage } from './JellyDropStage'
import { supportsLiveKitPreview } from '@/lib/kits/live-preview'
import { useLiveKitPreview } from './useLiveKitPreview'
const KitSqlEditor = dynamic(
  () => import('./developer-tools/KitSqlEditor').then((module) => module.KitSqlEditor),
  {
    ssr: false,
    loading: () => <p className="p-4 text-xs text-muted-foreground">Opening SQL editor…</p>,
  },
)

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

export function KitWorkspace({
  kit,
  toolbarTarget,
  onStatusChange,
}: {
  kit: Kit
  toolbarTarget?: HTMLElement | null
  onStatusChange?: (message: string) => void
}) {
  const initialOptions = useMemo(
    () => Object.fromEntries(workspaceFields(kit).map((f) => [f.key, f.value])),
    [kit],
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
  const [livePending, setLivePending] = useState(false)
  const fields = useMemo(() => workspaceFields(kit, options), [kit, options])
  const profile = workbenchProfile(kit)
  const livePreview = supportsLiveKitPreview(kit)
  const liveActive = livePreview && !files.length && text.length + secondary.length <= 500000
  const canOpen = acceptsFiles(kit) || profile === 'editor'
  const fileReadId = useRef(0)
  const sourceIsFileText = useRef(false)
  const groups = useMemo(() => workbenchControls(kit, fields), [kit, fields])
  const [groupId, setGroupId] = useState(groups[0]?.id || 'settings')
  const group = groups.find((item) => item.id === groupId) || groups[0]!
  const [pane, setPane] = useState<'input' | 'output' | 'split'>(
    livePreview && profile === 'editor' ? 'split' : 'input',
  )
  const executePreview = useCallback(
    async (signal: AbortSignal) => {
      const { runKit } = await import('@/lib/kits/runtime')
      if (signal.aborted) throw new Error('Preview cancelled.')
      return runKit(kit, { text, secondary, options, files: [] }, { signal })
    },
    [kit, text, secondary, options],
  )
  useLiveKitPreview({
    enabled: liveActive && !busy,
    execute: executePreview,
    onResult: setResult,
    onError: (message) => {
      setError(message)
      if (message) setResult(null)
    },
    onPending: setLivePending,
  })
  const [zoom, setZoom] = useState(100)
  const sourceUrls = useMemo(() => files.map((file) => URL.createObjectURL(file)), [files])
  useEffect(() => () => sourceUrls.forEach((url) => URL.revokeObjectURL(url)), [sourceUrls])
  useEffect(() => {
    onStatusChange?.(
      busy
        ? progress || 'Processing…'
        : livePending
          ? 'Updating preview…'
          : error
            ? 'Check your input'
            : result
              ? 'Result ready to export'
              : files.length
                ? files.length + ' file' + (files.length === 1 ? '' : 's') + ' · Ready'
                : 'Ready',
    )
  }, [busy, progress, livePending, error, result, files.length, onStatusChange])
  const picker = useRef<HTMLInputElement | null>(null),
    abortRef = useRef<AbortController | null>(null)
  const urls = useMemo(
    () => (result?.files || []).map((f) => URL.createObjectURL(f.blob)),
    [result],
  )
  useEffect(() => () => urls.forEach((url) => URL.revokeObjectURL(url)), [urls])
  useEffect(
    () => () => {
      fileReadId.current++
      abortRef.current?.abort()
    },
    [],
  )
  useEffect(() => {
    const incoming = takeKitFiles(kit.slug)
    if (incoming.length) choose(incoming)
    // The page key owns this single-use file handoff.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    const request = ++fileReadId.current
    sourceIsFileText.current = false
    setFiles(next)
    if (profile === 'editor') {
      setText('')
      const file = next[0]
      if (
        file &&
        file.size <= 2 * 1024 * 1024 &&
        (/^text\//.test(file.type) ||
          /\.(json|csv|tsv|txt|md|html|css|js|ts|sql|yml|yaml|xml|svg)$/i.test(file.name))
      ) {
        void file
          .text()
          .then((value) => {
            if (fileReadId.current === request) {
              sourceIsFileText.current = true
              setText(value)
            }
          })
          .catch(() => {
            if (fileReadId.current === request) setError('The file could not be opened as text.')
          })
      }
    }
    setResult(null)
    setPane(livePreview && profile === 'editor' ? 'split' : 'input')
    setZoom(100)
    setError('')
  }
  function editText(value: string) {
    if (profile === 'editor' && files.length) {
      fileReadId.current++
      sourceIsFileText.current = false
      setFiles([])
    }
    setText(value)
  }
  async function run(event: React.FormEvent) {
    event.preventDefault()
    if (busy || liveActive) return
    setBusy(true)
    setError('')
    setProgress('Processing on your device…')
    setResult(null)
    const controller = new AbortController()
    abortRef.current = controller
    const timer = setTimeout(() => controller.abort(), 240000)
    try {
      const { runKit } = await import('@/lib/kits/runtime')
      const input: KitInput = {
        text,
        secondary,
        options,
        files: sourceIsFileText.current ? [] : files,
      }
      const output = await runKit(kit, input, {
        signal: controller.signal,
        progress: (message) => {
          if (!controller.signal.aborted) setProgress(message)
        },
      })
      if (!controller.signal.aborted) {
        setResult(output)
        if (profile !== 'calculator' && !livePreview) setPane('output')
      }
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
  if (kit.engine === 'clock')
    return (
      <div className={styles.interactiveStage}>
        <KitClock kit={kit} />
      </div>
    )
  if (kit.engine === 'recorder')
    return (
      <div className={styles.interactiveStage}>
        <KitRecorder kit={kit} />
      </div>
    )
  if (kit.slug === 'keyboard-tester')
    return (
      <section className="m-auto w-full max-w-3xl p-8">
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
  const fileFirst = acceptsFiles(kit) && !showText(kit) && files.length === 0
  const scientific =
    kit.slug === 'scientific-calculator' || kit.slug === 'scientific-calculator-pro'
  const outputText = result?.text ?? result?.markdown ?? result?.html ?? ''
  const filePicker = (
    <input
      ref={picker}
      type="file"
      multiple
      accept={
        acceptsFiles(kit)
          ? fileAccept(kit)
          : '.txt,.md,.json,.csv,.tsv,.html,.css,.js,.ts,.sql,.yml,.yaml,.xml,.svg'
      }
      onChange={(event) => {
        if (event.target.files?.length) choose(Array.from(event.target.files))
        event.target.value = ''
      }}
      disabled={busy}
      className="sr-only"
      id="kit-files"
      aria-label="Choose workspace files"
    />
  )
  function reset() {
    fileReadId.current++
    sourceIsFileText.current = false
    setText('')
    setSecondary('')
    setFiles([])
    setOptions({ ...initialOptions })
    setResult(null)
    setError('')
    setPane(livePreview && profile === 'editor' ? 'split' : 'input')
    setZoom(100)
    if (picker.current) picker.current.value = ''
  }
  function save(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(outputText)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Clipboard access is unavailable. Select and copy the result manually.')
    }
  }
  async function exportResult() {
    if (!result) return
    if (result.files && result.files.length > 1) {
      await downloadBundle()
      return
    }
    const first = result.files?.[0]
    if (first) save(first.blob, first.name)
    else save(new Blob([outputText], { type: 'text/plain;charset=utf-8' }), kit.slug + '.txt')
  }
  const actions = (
    <>
      {canOpen && (
        <button
          type="button"
          disabled={busy}
          onClick={() => picker.current?.click()}
          className={cn(styles.actionButton, 'liquid-glass-control')}
        >
          <FacetedGlyph kind="folder" size={13} />
          Open
        </button>
      )}
      {busy ? (
        <button
          type="button"
          onClick={() => abortRef.current?.abort()}
          className={cn(styles.actionButton, 'liquid-glass-btn')}
        >
          <FacetedGlyph kind="spinner" size={13} className="animate-spin" />
          Cancel
        </button>
      ) : (
        !liveActive && (
          <button
            type="submit"
            form="kit-workspace-form"
            disabled={fileFirst}
            className={cn(styles.actionButton, 'liquid-glass-btn-accent')}
          >
            <FacetedGlyph kind="wrench" size={13} />
            {workbenchAction(kit)}
          </button>
        )
      )}
      <button
        type="button"
        disabled={busy}
        onClick={reset}
        aria-label="Reset tool"
        title="Reset tool"
        className={styles.iconButton}
      >
        <FacetedGlyph kind="refresh" size={13} />
      </button>
      {(['editor', 'generator', 'calculator'].includes(profile) || result?.text !== undefined) && (
        <button
          type="button"
          disabled={livePending || !result || !outputText}
          onClick={() => void copy()}
          className={cn(styles.actionButton, 'liquid-glass-control')}
        >
          <FacetedGlyph kind={copied ? 'check' : 'copy'} size={13} />
          {copied ? 'Copied' : 'Copy'}
        </button>
      )}
      <button
        type="button"
        disabled={livePending || !result}
        onClick={() => void exportResult()}
        className={cn(styles.actionButton, 'liquid-glass-control')}
      >
        <FacetedGlyph kind="download" size={13} />
        Export
      </button>
    </>
  )
  const sourceEditor = (
    <div className={styles.editorPane}>
      <label htmlFor="kit-primary-input" className={styles.editorLabel}>
        {inputLabel(kit)}
      </label>
      {['sql-formatter', 'sql-minifier'].includes(kit.slug) ? (
        <KitSqlEditor
          value={text}
          onChange={editText}
          disabled={busy}
          dialect={options.dialect}
          ariaLabel={inputLabel(kit)}
          placeholder={sample(kit)}
        />
      ) : (
        <textarea
          id="kit-primary-input"
          aria-label={inputLabel(kit)}
          value={text}
          onChange={(event) => editText(event.target.value)}
          disabled={busy}
          spellCheck={false}
          placeholder={sample(kit)}
          className={styles.sourceText}
        />
      )}
      {secondaryInput && (
        <>
          <label htmlFor="kit-secondary-input" className={styles.editorLabel}>
            {kit.slug === 'weighted-average'
              ? 'Weights (one per value)'
              : kit.slug === 'http-client'
                ? 'Request body (optional)'
                : kit.slug === 'csv-sort-filter'
                  ? 'Keep rows containing (optional)'
                  : 'Second input / comparison'}
          </label>
          <textarea
            id="kit-secondary-input"
            value={secondary}
            onChange={(event) => setSecondary(event.target.value)}
            disabled={busy}
            spellCheck={false}
            className={styles.sourceText}
          />
        </>
      )}
    </div>
  )
  const waitingOutput = (
    <div className={styles.emptyOutput}>
      <FacetedGlyph
        kind={busy ? 'spinner' : 'file'}
        size={26}
        className={busy ? 'animate-spin' : ''}
      />
      <p>{busy ? progress : 'Your output appears here'}</p>
    </div>
  )
  const output = result ? <KitResultView kit={kit} result={result} urls={urls} /> : waitingOutput
  function orderedFiles() {
    function move(index: number, delta: number) {
      if (busy) return
      const ordered = [...files],
        other = index + delta
      if (other < 0 || other >= ordered.length) return
      ;[ordered[index], ordered[other]] = [ordered[other]!, ordered[index]!]
      setFiles(ordered)
      setResult(null)
    }
    return (
      <div className={styles.canvasArea}>
        <ol className="w-full max-w-xl space-y-3" aria-label="File order">
          {files.map((file, index) => (
            <li key={index} className={styles.fileItem}>
              <span className="text-xs text-muted-foreground">{index + 1}</span>
              <FacetedGlyph kind="file" size={18} />
              <span className="min-w-0 flex-1 truncate">{file.name}</span>
              <button
                type="button"
                disabled={busy || index === 0}
                aria-label={`Move ${file.name} up`}
                onClick={() => move(index, -1)}
                className="liquid-glass-control rounded-md px-2 py-1 disabled:opacity-30"
              >
                ↑
              </button>
              <button
                type="button"
                disabled={busy || index === files.length - 1}
                aria-label={`Move ${file.name} down`}
                onClick={() => move(index, 1)}
                className="liquid-glass-control rounded-md px-2 py-1 disabled:opacity-30"
              >
                ↓
              </button>
              <button
                type="button"
                disabled={busy}
                aria-label={`Remove ${file.name}`}
                onClick={() => {
                  setFiles(files.filter((_, n) => n !== index))
                  setResult(null)
                }}
                className="liquid-glass-control rounded-md px-2 py-1"
              >
                ×
              </button>
            </li>
          ))}
        </ol>
      </div>
    )
  }
  function inputPreview() {
    if (files.length > 1) return orderedFiles()
    const first = files[0],
      url = sourceUrls[0]
    if (first && url && first.type.startsWith('image/'))
      return (
        <div className={styles.canvasArea}>
          <img
            src={url}
            alt="Original image"
            className={styles.canvasImage}
            style={{
              width: zoom + '%',
              height: zoom + '%',
              maxWidth: 'none',
              maxHeight: 'none',
              flexShrink: 0,
            }}
          />
        </div>
      )
    if (first && first.type === 'application/pdf')
      return (
        <div className="min-h-0 flex-1 overflow-auto p-4">
          <KitPDFPreview file={first} />
        </div>
      )
    if (first && url && first.type.startsWith('audio/'))
      return (
        <div className={styles.canvasArea}>
          <audio controls src={url} className="w-full max-w-2xl" />
        </div>
      )
    if (first && url && first.type.startsWith('video/'))
      return (
        <div className={styles.canvasArea}>
          <video controls playsInline src={url} className="max-h-full max-w-full" />
        </div>
      )
    if (files.length)
      return (
        <div className={styles.canvasArea}>
          <div className="w-full max-w-xl space-y-3">
            <h2 className="mb-5 text-center text-sm font-semibold">Selected files</h2>
            {files.map((file, index) => (
              <div key={index} className={styles.fileItem}>
                <FacetedGlyph kind="file" size={18} />
                <span className="min-w-0 flex-1 truncate">{file.name}</span>
                <span className="text-[10px] text-muted-foreground">
                  {(file.size / 1024).toFixed(1)} KB
                </span>
              </div>
            ))}
          </div>
        </div>
      )
    return result ? (
      output
    ) : (
      <div className={styles.emptyOutput}>
        <FacetedGlyph kind={profile === 'generator' ? 'lock' : 'sliders'} size={30} />
        <p>
          {profile === 'generator'
            ? 'Choose your settings, then generate'
            : 'Adjust the settings to create your preview'}
        </p>
      </div>
    )
  }
  const fieldView = (field: KitField) => (
    <Field
      key={field.key}
      field={field}
      value={options[field.key] ?? field.value}
      disabled={busy}
      onChange={(value) => setOptions((current) => updateKitOption(kit, current, field.key, value))}
    />
  )
  const keypad = [
    { label: 'sin', value: 'sin(' },
    { label: 'cos', value: 'cos(' },
    { label: 'tan', value: 'tan(' },
    { label: '(', value: '(' },
    { label: ')', value: ')' },
    { label: 'ln', value: 'ln(' },
    { label: 'log', value: 'log(' },
    { label: '√', value: 'sqrt(' },
    { label: 'x²', value: '^2' },
    { label: 'xʸ', value: '^' },
    { label: '7', value: '7' },
    { label: '8', value: '8' },
    { label: '9', value: '9' },
    { label: '÷', value: '/' },
    { label: 'AC', value: 'clear' },
    { label: '4', value: '4' },
    { label: '5', value: '5' },
    { label: '6', value: '6' },
    { label: '×', value: '*' },
    { label: '⌫', value: 'backspace' },
    { label: '1', value: '1' },
    { label: '2', value: '2' },
    { label: '3', value: '3' },
    { label: '−', value: '-' },
    { label: 'π', value: 'pi' },
    { label: '0', value: '0' },
    { label: '.', value: '.' },
    { label: 'e', value: 'e' },
    { label: '+', value: '+' },
    { label: '=', value: 'equals' },
  ]
  return (
    <div className={styles.toolWorkspace} data-profile={profile}>
      {filePicker}
      {toolbarTarget ? (
        createPortal(actions, toolbarTarget)
      ) : (
        <div className={styles.stageBar}>{actions}</div>
      )}
      {error && (
        <div
          role="alert"
          className={cn(
            styles.inlineMessage,
            'flex items-start gap-3 text-red-600 dark:text-red-400',
          )}
        >
          <span className="flex-1 whitespace-pre-wrap break-words">{error}</span>
          <button type="button" aria-label="Dismiss tool error" onClick={() => setError('')}>
            <FacetedGlyph kind="close" size={12} />
          </button>
        </div>
      )}
      <form
        id="kit-workspace-form"
        aria-label={kit.name + ' controls'}
        onSubmit={run}
        className={fileFirst ? styles.emptyStage : styles.workbench}
        data-profile={profile}
        data-rail={groups.length > 1}
        onDragOver={(event) => {
          if (canOpen && event.dataTransfer.types.includes('Files')) {
            event.preventDefault()
            setDragging(true)
          }
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
        }}
        onDrop={(event) => {
          if (canOpen) {
            event.preventDefault()
            setDragging(false)
            if (!busy && event.dataTransfer.files.length)
              choose(Array.from(event.dataTransfer.files))
          }
        }}
      >
        {fileFirst ? (
          <div
            className="flex min-h-0 flex-1"
            tabIndex={0}
            onPaste={(event) => {
              if (event.clipboardData.files.length) {
                event.preventDefault()
                choose(Array.from(event.clipboardData.files))
              }
            }}
          >
            <JellyDropStage
              tone={
                kit.category === 'pdf'
                  ? 'pdf'
                  : kit.category === 'images'
                    ? 'images'
                    : kit.category === 'data'
                      ? 'data'
                      : kit.category === 'text'
                        ? 'text'
                        : 'brand'
              }
              icon={
                kit.engine === 'image'
                  ? 'image-plus'
                  : kit.engine === 'media'
                    ? 'activity'
                    : 'file'
              }
              tip={KIT_NOTES[kit.slug]}
              title={
                kit.slug === 'heic-to-jpg'
                  ? 'Drop iPhone HEIC photos to convert'
                  : kit.slug === 'pdf-watermark-remover'
                    ? 'Drop a PDF with a watermark'
                    : kit.slug === 'pdf-to-markdown'
                      ? 'Drop a PDF to convert to Markdown'
                      : kit.slug === 'pdf-to-excel'
                        ? 'Drop a PDF with tables'
                        : fileAccept(kit)?.includes('image/')
                          ? 'Drop an image'
                          : fileAccept(kit) === 'application/pdf'
                            ? 'Drop a PDF'
                            : 'Drop your files'
              }
              subtitle={
                kit.slug === 'heic-to-jpg'
                  ? 'Convert Apple HEIC and HEIF photos to JPG or PNG locally in your browser. Nothing is uploaded.'
                  : kit.slug === 'pdf-watermark-remover'
                    ? 'Remove watermarks, text overlays, or faint background stamps from PDF pages locally. Nothing is uploaded.'
                    : kit.description + ' Nothing is uploaded.'
              }
              buttonLabel="Choose files"
              dragging={dragging}
              onPick={() => picker.current?.click()}
              belowNote="Up to 100 files · 128 MB · Runs locally in your browser"
            />
          </div>
        ) : (
          <>
            {groups.length > 1 && (
              <nav aria-label="Editing tools" className={styles.toolRail}>
                {groups.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    aria-label={item.label + ' settings'}
                    title={item.label}
                    aria-pressed={group.id === item.id}
                    onClick={() => setGroupId(item.id)}
                    className={styles.railButton}
                  >
                    <FacetedGlyph kind={item.icon} size={18} />
                  </button>
                ))}
              </nav>
            )}
            <section
              className={cn(styles.stage, dragging && styles.dragging)}
              aria-label="Tool editing area"
            >
              <div className={styles.stageBar}>
                {profile !== 'calculator' && profile !== 'generator' && (
                  <div role="tablist" aria-label="Workspace views" className="flex gap-1">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={pane === 'input'}
                      onClick={() => setPane('input')}
                      className={styles.stageTab}
                    >
                      {profile === 'editor'
                        ? 'Input'
                        : profile === 'document'
                          ? 'Document'
                          : 'Original'}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={pane === 'output'}
                      onClick={() => setPane('output')}
                      className={styles.stageTab}
                    >
                      {profile === 'canvas' || profile === 'document' ? 'Preview' : 'Output'}
                    </button>
                    {profile === 'editor' && (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={pane === 'split'}
                        onClick={() => setPane('split')}
                        className={styles.stageTab}
                      >
                        Split
                      </button>
                    )}
                  </div>
                )}
                <span className={cn(styles.stageInfo, 'ml-auto')}>
                  {files.length
                    ? files[0]!.name + (files.length > 1 ? ' +' + (files.length - 1) : '')
                    : profile === 'calculator'
                      ? 'Calculate on your device'
                      : liveActive
                        ? livePending
                          ? 'Updating preview…'
                          : 'Live preview'
                        : text.length
                          ? text.length.toLocaleString() + ' characters'
                          : kit.name}
                </span>
                {showText(kit) && profile !== 'document' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      fileReadId.current++
                      sourceIsFileText.current = false
                      setFiles([])
                      setText(sample(kit))
                      setPane(livePreview && profile === 'editor' ? 'split' : 'input')
                    }}
                    className="shrink-0 text-[11px] font-medium text-brand-orange"
                  >
                    Sample
                  </button>
                )}
              </div>
              <div className={styles.stageArea}>
                {profile === 'editor' ? (
                  <div className={styles.editorGrid} data-split={pane === 'split'}>
                    {pane !== 'output' && sourceEditor}
                    {pane !== 'input' && (
                      <section aria-label="Kit result" className={styles.editorPane}>
                        <h2 className={styles.editorLabel}>Output</h2>
                        {output}
                      </section>
                    )}
                  </div>
                ) : profile === 'calculator' ? (
                  <div className={styles.formStage}>
                    <div className={styles.formCard}>
                      {showText(kit) && (
                        <label className="mb-5 block text-xs font-medium text-muted-foreground">
                          {scientific ? 'Expression · radians' : inputLabel(kit)}
                          <textarea
                            aria-label={scientific ? 'Calculator expression' : inputLabel(kit)}
                            value={text}
                            onChange={(event) => editText(event.target.value)}
                            placeholder={sample(kit)}
                            disabled={busy}
                            rows={scientific ? 2 : 4}
                            className="input mt-3 w-full resize-none font-mono text-lg"
                          />
                        </label>
                      )}
                      <div className={styles.numericFields}>{fields.map(fieldView)}</div>
                      {secondaryInput && (
                        <label className="mt-4 block text-xs">
                          Weights
                          <textarea
                            value={secondary}
                            onChange={(event) => setSecondary(event.target.value)}
                            className="input mt-2 w-full"
                          />
                        </label>
                      )}
                      {scientific && (
                        <div className={styles.calculatorKeys}>
                          {keypad.map((key) => (
                            <button
                              key={key.label}
                              type={key.value === 'equals' ? 'submit' : 'button'}
                              disabled={busy}
                              aria-label={
                                key.value === 'backspace'
                                  ? 'Delete last character'
                                  : key.value === 'clear'
                                    ? 'Clear expression'
                                    : undefined
                              }
                              onClick={() => {
                                if (key.value === 'equals') return
                                setText((value) =>
                                  key.value === 'clear'
                                    ? ''
                                    : key.value === 'backspace'
                                      ? value.slice(0, -1)
                                      : value + key.value,
                                )
                              }}
                              className={cn(
                                styles.calculatorKey,
                                key.value === 'equals' && 'text-brand-orange',
                              )}
                            >
                              {key.label}
                            </button>
                          ))}
                        </div>
                      )}
                      {!scientific && !liveActive && (
                        <button
                          type="submit"
                          disabled={busy}
                          className="liquid-glass-btn-accent mt-7 w-full rounded-xl px-5 py-3 text-sm font-semibold"
                        >
                          Calculate
                        </button>
                      )}
                    </div>
                  </div>
                ) : profile === 'document' && pane === 'input' ? (
                  <div className={styles.formStage}>
                    <div className={styles.formCard}>
                      <DocumentItemsEditor
                        kit={kit}
                        value={text}
                        onChange={setText}
                        disabled={busy}
                      />
                    </div>
                  </div>
                ) : (
                  <section aria-label="Kit result" className="flex min-h-0 flex-1 flex-col">
                    {pane === 'output' ? output : inputPreview()}
                  </section>
                )}
              </div>
              {files[0]?.type.startsWith('image/') && pane === 'input' && (
                <div className={styles.zoomBar}>
                  <button
                    type="button"
                    aria-label="Zoom image out"
                    disabled={zoom <= 25}
                    onClick={() => setZoom((value) => Math.max(25, value - 25))}
                    className={styles.iconButton}
                  >
                    −
                  </button>
                  <span>{zoom}%</span>
                  <button
                    type="button"
                    aria-label="Zoom image in"
                    disabled={zoom >= 200}
                    onClick={() => setZoom((value) => Math.min(200, value + 25))}
                    className={styles.iconButton}
                  >
                    +
                  </button>
                  <button type="button" onClick={() => setZoom(100)} className="px-2 text-xs">
                    Fit
                  </button>
                </div>
              )}
            </section>
            <aside
              className={styles.inspector}
              aria-label={profile === 'calculator' ? 'Calculation result' : 'Tool settings'}
            >
              {profile === 'calculator' ? (
                <>
                  <div className={styles.inspectorSection}>
                    <h2 className={styles.inspectorHeading}>
                      <FacetedGlyph kind="check-circle" size={14} />
                      Result
                    </h2>
                    {output}
                  </div>
                </>
              ) : (
                <>
                  <section className={styles.inspectorSection}>
                    <h2 className={styles.inspectorHeading}>
                      <FacetedGlyph kind="file" size={14} />
                      {profile === 'document' ? 'Document details' : 'Document'}
                    </h2>
                    <p className="break-words text-xs leading-relaxed text-muted-foreground">
                      {files.length
                        ? files.length +
                          ' file' +
                          (files.length === 1 ? '' : 's') +
                          ' · ' +
                          (files.reduce((total, file) => total + file.size, 0) / 1024).toFixed(1) +
                          ' KB'
                        : text.length
                          ? text.length.toLocaleString() +
                            ' characters · ' +
                            text.split('\n').length +
                            ' lines'
                          : 'No document yet.'}
                    </p>
                  </section>
                  {showText(kit) && profile !== 'editor' && profile !== 'document' && (
                    <section className={styles.inspectorSection}>
                      <label className="block text-xs text-muted-foreground">
                        {inputLabel(kit)}
                        <textarea
                          value={text}
                          onChange={(event) => editText(event.target.value)}
                          disabled={busy}
                          spellCheck={false}
                          placeholder={sample(kit)}
                          className="input mt-3 min-h-28 w-full font-mono text-xs"
                        />
                      </label>
                      {secondaryInput && (
                        <label className="mt-4 block text-xs text-muted-foreground">
                          Second input
                          <textarea
                            value={secondary}
                            onChange={(event) => setSecondary(event.target.value)}
                            disabled={busy}
                            className="input mt-2 w-full text-xs"
                          />
                        </label>
                      )}
                    </section>
                  )}
                  {!!group.fields.length && (
                    <section className={styles.inspectorSection}>
                      <h2 className={styles.inspectorHeading}>
                        <FacetedGlyph kind={group.icon} size={14} />
                        {profile === 'document' ? 'Details' : group.label}
                      </h2>
                      <div className={styles.inspectorFields}>{group.fields.map(fieldView)}</div>
                    </section>
                  )}
                </>
              )}
              {KIT_NOTES[kit.slug] && (
                <section className={styles.inspectorSection}>
                  <p className={styles.helpNote}>{KIT_NOTES[kit.slug]}</p>
                </section>
              )}
              <section className={styles.inspectorSection}>
                <details className={styles.helpNote}>
                  <summary className="cursor-pointer font-semibold text-foreground">
                    About this tool
                  </summary>
                  <p className="mt-3">{kit.description}</p>
                  <p className="mt-3">
                    {kit.slug === 'http-client'
                      ? 'The endpoint you choose receives the request. Your browser enforces CORS.'
                      : 'Processing happens on your device. Choose Export to keep a copy of the result.'}
                  </p>
                </details>
              </section>
              {kit.engine === 'media' && (
                <div className={styles.inspectorSection}>
                  <a
                    href="https://github.com/ffmpegwasm/ffmpeg.wasm#license"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[10px] text-muted-foreground underline underline-offset-2"
                  >
                    Media engine license and source
                  </a>
                </div>
              )}
            </aside>
          </>
        )}
      </form>
    </div>
  )
}
