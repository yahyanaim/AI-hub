'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Kit, KitFile } from '@/lib/kits/types'
import { takeKitFiles } from '@/lib/kits/file-handoff'
import type { ZipEntry, hexView, folderSummary } from '@/lib/kits/file-tools/core'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { useFileToolsWorker } from './useFileToolsWorker'
import styles from './file-tools.module.css'
type Hex = ReturnType<typeof hexView>
type Folder = ReturnType<typeof folderSummary>
const human = (bytes: number) =>
  bytes < 1024
    ? bytes + ' B'
    : bytes < 1048576
      ? (bytes / 1024).toFixed(1) + ' KB'
      : (bytes / 1048576).toFixed(1) + ' MB'
type DropEntry = {
  name?: string
  isFile: boolean
  isDirectory: boolean
  file?: (yes: (file: File) => void, no: (error: Error) => void) => void
  createReader?: () => {
    readEntries: (yes: (entries: DropEntry[]) => void, no: (error: Error) => void) => void
  }
}
async function droppedFiles(data: DataTransfer): Promise<File[]> {
  const entries = Array.from(data.items)
    .map((item) => item.webkitGetAsEntry?.() as unknown as DropEntry | null)
    .filter((entry): entry is DropEntry => !!entry)
  if (!entries.some((entry) => entry.isDirectory)) return Array.from(data.files)
  const files: File[] = []
  async function read(entry: DropEntry, path = '') {
    if (files.length >= 100000) throw new Error('Inspect up to 100,000 files in a folder.')
    if (entry.isFile && entry.file) {
      const file = await new Promise<File>((yes, no) => entry.file!(yes, no))
      if (path) Object.defineProperty(file, 'webkitRelativePath', { value: path + '/' + file.name })
      files.push(file)
      return
    }
    const reader = entry.createReader?.()
    if (!reader) return
    for (;;) {
      const batch = await new Promise<DropEntry[]>((yes, no) => reader.readEntries(yes, no))
      if (!batch.length) break
      for (const child of batch) await read(child, [path, entry.name].filter(Boolean).join('/'))
    }
  }
  for (const entry of entries) await read(entry)
  return files
}
export function FileToolsWorkbench({
  kit,
  toolbarTarget,
  onStatusChange,
}: {
  kit: Kit
  toolbarTarget?: HTMLElement | null
  onStatusChange?: (status: string) => void
}) {
  const run = useFileToolsWorker(),
    hexMode = kit.slug === 'hex-viewer',
    folderMode = kit.slug === 'folder-inspector',
    createOnly = kit.slug === 'zip-create'
  const [file, setFile] = useState<File | null>(null),
    [entries, setEntries] = useState<ZipEntry[]>([]),
    [selected, setSelected] = useState<string[]>([]),
    [outputs, setOutputs] = useState<KitFile[]>([])
  const [hex, setHex] = useState<Hex | null>(null),
    [folder, setFolder] = useState<Folder | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [query, setQuery] = useState(''),
    [page, setPage] = useState(1)
  const [search, setSearch] = useState(''),
    [searchMode, setSearchMode] = useState('text'),
    [offset, setOffset] = useState('0'),
    [endian, setEndian] = useState('little'),
    [showMatches, setShowMatches] = useState(100)
  const picker = useRef<HTMLInputElement>(null),
    folderPicker = useRef<HTMLInputElement>(null),
    createChoice = useRef(createOnly),
    generation = useRef(0),
    mounted = useRef(true),
    downloads = useRef(new Set<string>()),
    handoff = useRef<File[] | null>(null)
  const download = useCallback((blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob)
    downloads.current.add(url)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = name
    anchor.click()
    setTimeout(() => {
      URL.revokeObjectURL(url)
      downloads.current.delete(url)
    }, 30000)
  }, [])
  useEffect(() => {
    const urls = downloads.current
    const operations = generation
    mounted.current = true
    return () => {
      mounted.current = false
      operations.current++
      for (const url of urls) URL.revokeObjectURL(url)
      urls.clear()
    }
  }, [])
  const open = useCallback(
    async (files: File[], create = false) => {
      if (!files.length) {
        setBusy(false)
        return
      }
      const current = ++generation.current
      setBusy(true)
      setError('')
      setOutputs([])
      setFile(null)
      setEntries([])
      setHex(null)
      setFolder(null)
      try {
        if (folderMode) {
          if (files.length > 100000) throw new Error('Inspect up to 100,000 files.')
          const result = await run<Folder>({
            kind: 'folder',
            files,
            paths: files.map((file) => file.webkitRelativePath || file.name),
          })
          if (mounted.current && generation.current === current) {
            setFolder(result)
            setFile(null)
            setEntries([])
          }
        } else if (create || createOnly) {
          if (
            files.length > 2000 ||
            files.reduce((total, file) => total + file.size, 0) > 128 * 1024 * 1024
          )
            throw new Error('Create ZIPs with up to 2,000 files and 128 MB combined.')
          const result = await run<Blob>({
            kind: 'create',
            files,
            paths: files.map((file) => file.webkitRelativePath || file.name),
          })
          if (mounted.current && generation.current === current) {
            setOutputs([{ name: 'archive.zip', blob: result }])
            setEntries([])
            setFile(null)
            setHex(null)
          }
        } else {
          if (files.length !== 1) throw new Error('Open one file at a time, or choose Create ZIP.')
          if (files[0]!.size > 128 * 1024 * 1024) throw new Error('Open a file below 128 MB.')
          if (hexMode) {
            const result = await run<Hex>({ kind: 'open', mode: 'hex', file: files[0]! })
            if (mounted.current && generation.current === current) {
              setFile(files[0]!)
              setHex(result)
              setOffset('0')
              setSearch('')
            }
          } else {
            const result = await run<ZipEntry[]>({ kind: 'open', mode: 'zip', file: files[0]! })
            if (mounted.current && generation.current === current) {
              setFile(files[0]!)
              setEntries(result)
              setSelected(result.filter((entry) => !entry.directory).map((entry) => entry.name))
              setQuery('')
              setPage(1)
            }
          }
        }
      } catch (error) {
        if (mounted.current && generation.current === current)
          setError(error instanceof Error ? error.message : 'Could not open the file.')
      } finally {
        if (mounted.current && generation.current === current) setBusy(false)
      }
    },
    [folderMode, createOnly, hexMode, run],
  )
  const currentOpen = useRef(open)
  currentOpen.current = open
  useEffect(() => {
    handoff.current ??= takeKitFiles(kit.slug)
    if (handoff.current.length) void currentOpen.current(handoff.current, createOnly)
  }, [kit.slug, createOnly])
  useEffect(() => {
    onStatusChange?.(
      busy
        ? 'Processing locally…'
        : error
          ? 'Check the file or settings'
          : hex
            ? `${hex.bytes.toLocaleString()} bytes · ${file?.name || ''}`
            : folder
              ? `${folder.files.toLocaleString()} files · ${human(folder.totalBytes)}`
              : file
                ? `${entries.filter((entry) => !entry.directory).length} archive files · metadata only until extraction`
                : outputs.length
                  ? 'Archive ready to download'
                  : 'Open a file to begin',
    )
  }, [busy, error, hex, file, entries, folder, outputs.length, onStatusChange])
  async function extract() {
    if (!file || busy) return
    setBusy(true)
    setError('')
    try {
      const files = await run<KitFile[]>({ kind: 'extract', file, names: selected })
      if (mounted.current) setOutputs(files)
    } catch (error) {
      if (mounted.current) setError((error as Error).message)
    } finally {
      if (mounted.current) setBusy(false)
    }
  }
  async function exportAll() {
    if (!outputs.length || busy) return
    if (outputs.length === 1) {
      download(outputs[0]!.blob, outputs[0]!.name)
      return
    }
    setBusy(true)
    setError('')
    try {
      const zip = await run<Blob>({
        kind: 'create',
        files: outputs.map((output) => new File([output.blob], output.name)),
      })
      if (mounted.current) download(zip, 'selected-files.zip')
    } catch (error) {
      if (mounted.current) setError((error as Error).message)
    } finally {
      if (mounted.current) setBusy(false)
    }
  }
  async function updateHex(overrides: Record<string, string> = {}) {
    if (!file || busy) return
    setBusy(true)
    setError('')
    try {
      const options = {
        offset,
        search,
        searchMode,
        endian,
        previewBytes: '512',
        inspectOffset: hex?.inspector?.offset?.toString() || offset,
        ...overrides,
      }
      const result = await run<Hex>({ kind: 'hex', file, options })
      if (mounted.current) {
        setHex(result)
        setOffset(String(result.offset))
        setShowMatches(100)
      }
    } catch (error) {
      if (mounted.current) setError((error as Error).message)
    } finally {
      if (mounted.current) setBusy(false)
    }
  }
  const filtered = entries.filter((entry) =>
      entry.name.toLowerCase().includes(query.toLowerCase()),
    ),
    pages = Math.max(1, Math.ceil(filtered.length / 200)),
    currentPage = Math.min(page, pages)
  const toolbar = (
    <div className={styles.actions}>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          createChoice.current = createOnly
          ;(folderMode ? folderPicker : picker).current?.click()
        }}
      >
        <FacetedGlyph kind="folder" size={13} />
        {folderMode ? 'Choose folder' : createOnly ? 'Choose files' : 'Open'}
      </button>
      {kit.slug === 'zip-tool' && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            createChoice.current = true
            picker.current?.click()
          }}
        >
          Create ZIP
        </button>
      )}
      {outputs.length > 0 && (
        <button
          type="button"
          className={styles.primary}
          disabled={busy}
          onClick={() => void exportAll()}
        >
          <FacetedGlyph kind="download" size={13} />
          {outputs.length === 1 ? 'Download' : 'Download selected ZIP'}
        </button>
      )}
    </div>
  )
  return (
    <div
      className={styles.workspace}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault()
        if (busy) return
        setBusy(true)
        void droppedFiles(event.dataTransfer)
          .then((files) =>
            open(
              files,
              createOnly ||
                (kit.slug === 'zip-tool' &&
                  (files.length > 1 || !/^.+\.zip$/i.test(files[0]?.name || ''))),
            ),
          )
          .catch((error) => {
            if (mounted.current) {
              setError(error.message)
              setBusy(false)
            }
          })
      }}
    >
      <input
        ref={picker}
        hidden
        type="file"
        multiple={createOnly || kit.slug === 'zip-tool'}
        accept={
          hexMode || createOnly || kit.slug === 'zip-tool' ? undefined : '.zip,application/zip'
        }
        onChange={(event) => {
          const files = Array.from(event.target.files || [])
          event.target.value = ''
          void open(files, createChoice.current)
        }}
      />
      <input
        ref={folderPicker}
        hidden
        type="file"
        multiple
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={(event) => {
          const files = Array.from(event.target.files || [])
          event.target.value = ''
          void open(files)
        }}
      />
      {toolbarTarget ? createPortal(toolbar, toolbarTarget) : toolbar}
      {error && (
        <p className={styles.error} role="alert">
          {error}
          <button type="button" aria-label="Dismiss file error" onClick={() => setError('')}>
            ×
          </button>
        </p>
      )}
      {busy && (
        <p className={styles.progress} role="status">
          Processing on this device…
        </p>
      )}
      {!file && !folder && !outputs.length ? (
        <div className={styles.empty}>
          <FacetedGlyph kind={hexMode ? 'cpu' : folderMode ? 'folder' : 'file'} size={48} />
          <h2>
            {hexMode
              ? 'Inspect a file byte by byte'
              : folderMode
                ? 'See what is in your folder'
                : createOnly
                  ? 'Create a ZIP archive'
                  : 'Browse an archive'}
          </h2>
          <p>
            {hexMode
              ? 'Search text or hexadecimal bytes and inspect numeric values at any offset.'
              : folderMode
                ? 'Count files by extension and MIME type without reading or uploading their contents.'
                : 'Choose files or drop them here. Archive browsing reads directory metadata; files are decompressed only when you extract them.'}
          </p>
          <button
            className={styles.primary}
            type="button"
            disabled={busy}
            onClick={() => {
              createChoice.current = createOnly
              ;(folderMode ? folderPicker : picker).current?.click()
            }}
          >
            {folderMode ? 'Choose folder' : createOnly ? 'Choose files' : 'Choose file'}
          </button>
        </div>
      ) : hex ? (
        <div className={styles.hexBody}>
          <section className={styles.main}>
            <form
              className={styles.controls}
              onSubmit={(event) => {
                event.preventDefault()
                void updateHex({ inspectOffset: String(Number(offset)) })
              }}
            >
              <label>
                Offset
                <input
                  value={offset}
                  disabled={busy}
                  onChange={(event) => setOffset(event.target.value)}
                  placeholder="0 or 0x100"
                />
              </label>
              <button type="submit" disabled={busy}>
                Go
              </button>
              <label>
                Search
                <input
                  value={search}
                  disabled={busy}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
              <select
                aria-label="Search format"
                disabled={busy}
                value={searchMode}
                onChange={(event) => setSearchMode(event.target.value)}
              >
                <option value="text">Text (UTF-8)</option>
                <option value="hex">Hex bytes</option>
              </select>
              <button type="submit" disabled={busy}>
                Search
              </button>
            </form>
            <div className={styles.hexScroll}>
              <table className={styles.hexTable}>
                <thead>
                  <tr>
                    <th>Offset</th>
                    <th>Bytes</th>
                    <th>ASCII</th>
                  </tr>
                </thead>
                <tbody>
                  {hex.rows.map((row) => (
                    <tr key={row.offset}>
                      <th>{row.offset.toString(16).padStart(8, '0')}</th>
                      <td>
                        {row.hex
                          .split(' ')
                          .filter(Boolean)
                          .map((byte, index) => (
                            <button
                              key={index}
                              type="button"
                              disabled={busy}
                              aria-label={`Inspect byte at ${row.offset + index}`}
                              aria-pressed={hex.inspector?.offset === row.offset + index}
                              onClick={() =>
                                void updateHex({ inspectOffset: String(row.offset + index) })
                              }
                            >
                              {byte}
                            </button>
                          ))}
                      </td>
                      <td>{row.ascii}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className={styles.pagination}>
              <button
                disabled={busy || hex.offset === 0}
                onClick={() =>
                  void updateHex({
                    offset: String(Math.max(0, hex.offset - 512)),
                    inspectOffset: String(Math.max(0, hex.offset - 512)),
                  })
                }
              >
                Previous
              </button>
              <span>
                {hex.offset.toLocaleString()}–
                {Math.min(hex.bytes, hex.offset + hex.previewBytes).toLocaleString()} of{' '}
                {hex.bytes.toLocaleString()}
              </span>
              <button
                disabled={busy || hex.offset + hex.previewBytes >= hex.bytes}
                onClick={() =>
                  void updateHex({
                    offset: String(hex.offset + 512),
                    inspectOffset: String(hex.offset + 512),
                  })
                }
              >
                Next
              </button>
            </div>
          </section>
          <aside className={styles.inspector}>
            <section>
              <h3>Value inspector</h3>
              <label>
                Byte order
                <select
                  value={endian}
                  disabled={busy}
                  onChange={(event) => {
                    setEndian(event.target.value)
                    void updateHex({ endian: event.target.value })
                  }}
                >
                  <option value="little">Little endian</option>
                  <option value="big">Big endian</option>
                </select>
              </label>
              <dl>
                {Object.entries(hex.inspector || {}).map(([name, value]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{String(value)}</dd>
                  </div>
                ))}
              </dl>
            </section>
            {search && (
              <section>
                <h3>Search matches</h3>
                <p>
                  {hex.matches.length}
                  {hex.matchesTruncated ? '+' : ''} matches
                </p>
                <div className={styles.matches}>
                  {hex.matches.slice(0, showMatches).map((match) => (
                    <button
                      type="button"
                      key={match}
                      disabled={busy}
                      onClick={() =>
                        void updateHex({
                          offset: String(Math.floor(match / 16) * 16),
                          inspectOffset: String(match),
                        })
                      }
                    >
                      0x{match.toString(16)} · {match}
                    </button>
                  ))}
                </div>
                {hex.matches.length > showMatches && (
                  <button type="button" onClick={() => setShowMatches((value) => value + 100)}>
                    More matches
                  </button>
                )}
              </section>
            )}
          </aside>
        </div>
      ) : folder ? (
        <div className={styles.scroll}>
          <h2 className={styles.sectionTitle}>Folder overview</h2>
          <p className={styles.note}>
            {folder.files.toLocaleString()} files · {human(folder.totalBytes)}
          </p>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Extension</th>
                <th>Files</th>
                <th>Total size</th>
              </tr>
            </thead>
            <tbody>
              {folder.byType.map((type) => (
                <tr key={type.extension}>
                  <th>{type.extension}</th>
                  <td>{type.files.toLocaleString()}</td>
                  <td>{human(type.bytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3 className={styles.sectionTitle}>MIME types</h3>
          <table className={styles.table}>
            <tbody>
              {folder.byMIME.map((type) => (
                <tr key={type.mime}>
                  <th>{type.mime}</th>
                  <td>{type.files.toLocaleString()}</td>
                  <td>{human(type.bytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            type="button"
            className={styles.button}
            onClick={() =>
              download(
                new Blob([JSON.stringify(folder, null, 2)], { type: 'application/json' }),
                'folder-overview.json',
              )
            }
          >
            Download overview JSON
          </button>
        </div>
      ) : file ? (
        <>
          <div className={styles.controls}>
            <input
              type="search"
              aria-label="Filter archive entries"
              placeholder="Filter files…"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setPage(1)
              }}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                setSelected(filtered.filter((entry) => !entry.directory).map((entry) => entry.name))
              }
            >
              Select filtered
            </button>
            <button type="button" disabled={busy} onClick={() => setSelected([])}>
              Clear
            </button>
            <span>{selected.length} selected</span>
            <button
              className={styles.primary}
              type="button"
              disabled={busy || !selected.length}
              onClick={() => void extract()}
            >
              Extract selected
            </button>
          </div>
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>
                    <span className="sr-only">Select</span>
                  </th>
                  <th>Name</th>
                  <th>Size</th>
                  <th>Compressed</th>
                  <th>Method</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice((currentPage - 1) * 200, currentPage * 200).map((entry, index) => (
                  <tr key={`${entry.name}-${index}`}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select ${entry.name}`}
                        checked={!entry.directory && selected.includes(entry.name)}
                        disabled={busy || entry.directory}
                        onChange={(event) =>
                          setSelected((values) =>
                            event.target.checked
                              ? [...values, entry.name]
                              : values.filter((name) => name !== entry.name),
                          )
                        }
                      />
                    </td>
                    <th className={styles.fileName}>
                      {entry.name}
                      {entry.encrypted && <small> · encrypted</small>}
                    </th>
                    <td>{human(entry.bytes)}</td>
                    <td>{human(entry.compressedBytes)}</td>
                    <td>
                      {entry.method === 0
                        ? 'Stored'
                        : entry.method === 8
                          ? 'Deflate'
                          : entry.method}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={styles.pagination}>
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage((value) => value - 1)}
            >
              Previous
            </button>
            <span>
              Page {currentPage} of {pages} · {filtered.length} entries
            </span>
            <button
              type="button"
              disabled={currentPage >= pages}
              onClick={() => setPage((value) => value + 1)}
            >
              Next
            </button>
          </div>
        </>
      ) : null}
      {outputs.length > 0 && (
        <section className={styles.results}>
          <h3>
            {outputs.length === 1 ? 'Ready to download' : `${outputs.length} extracted files`}
          </h3>
          <div>
            {outputs.slice(0, 100).map((output, index) => (
              <button type="button" key={index} onClick={() => download(output.blob, output.name)}>
                <FacetedGlyph kind="download" size={12} />
                <span>{output.name}</span>
                <small>{human(output.blob.size)}</small>
              </button>
            ))}
          </div>
          {outputs.length > 100 && <p>Use Download selected ZIP for all {outputs.length} files.</p>}
        </section>
      )}
    </div>
  )
}
