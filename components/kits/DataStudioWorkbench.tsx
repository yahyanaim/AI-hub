'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Kit } from '@/lib/kits/types'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { takeKitFiles } from '@/lib/kits/file-handoff'
import {
  replaceStudioJson,
  STUDIO_MAX_BYTES,
  type StudioTable,
  type StudioValue,
  type StudioRow,
  type TableOperation,
  type DataStudioRequest,
} from '@/lib/kits/data-studio'
import { useDataStudioWorker } from './data-studio/useDataStudioWorker'
import { JsonTree } from './data-studio/JsonTree'
import styles from './data-studio/data-studio.module.css'

type Profile = {
  id: string
  name: string
  type: string
  missing: number
  unique: number
  min?: number
  max?: number
  mean?: number
}[]
const sampleCsv =
  'Name,Team,Score\nAmina,Design,92\nOmar,Engineering,87\nNoor,Design,95\nLina,Engineering,90'
const sampleJson =
  '{\n  "project": "AIHubTools",\n  "tools": [\n    { "name": "CSV Studio", "local": true },\n    { "name": "JSON Studio", "local": true }\n  ]\n}'
function saveText(text: string, filename: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
export function DataStudioWorkbench({
  kit,
  toolbarTarget,
  onStatusChange,
}: {
  kit: Kit
  toolbarTarget?: HTMLElement | null
  onStatusChange?: (message: string) => void
}) {
  const csv = kit.slug.startsWith('csv')
  const run = useDataStudioWorker()
  const picker = useRef<HTMLInputElement>(null)
  const [source, setSource] = useState('')
  const [filename, setFilename] = useState(csv ? 'table.csv' : 'document.json')
  const [table, setTable] = useState<StudioTable | null>(null)
  const tableRef = useRef<StudioTable | null>(null)
  const past = useRef<StudioTable[]>([]),
    future = useRef<StudioTable[]>([])
  const [historyVersion, setHistoryVersion] = useState(0)
  const [value, setValue] = useState<StudioValue | undefined>()
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const [view, setView] = useState<'table' | 'profile' | 'chart' | 'source'>(
    csv ? 'table' : 'source',
  )
  const [jsonView, setJsonView] = useState<'split' | 'source' | 'tree' | 'output'>('split')
  const [query, setQuery] = useState(''),
    [filterColumn, setFilterColumn] = useState('')
  const [sort, setSort] = useState(''),
    [descending, setDescending] = useState(false)
  const [rowIds, setRowIds] = useState<string[]>([]),
    [profile, setProfile] = useState<Profile>([])
  const [page, setPage] = useState(1),
    [visibleColumns, setVisibleColumns] = useState<string[]>([])
  const [selectedColumn, setSelectedColumn] = useState(''),
    [secondColumn, setSecondColumn] = useState('')
  const [fillValue, setFillValue] = useState(''),
    [separator, setSeparator] = useState(' ')
  const [exportFormat, setExportFormat] = useState<'csv' | 'tsv' | 'json' | 'sql'>('csv')
  const [safeSpreadsheet, setSafeSpreadsheet] = useState(true),
    [exportFiltered, setExportFiltered] = useState(true)
  const [delimiter, setDelimiter] = useState('')
  const [output, setOutput] = useState(''),
    [outputFormat, setOutputFormat] = useState('json')
  const [jsonPath, setJsonPath] = useState('$'),
    [treeSearch, setTreeSearch] = useState(''),
    [treeEpoch, setTreeEpoch] = useState(0)
  const [expanded, setExpanded] = useState(false),
    [copied, setCopied] = useState(false)
  const [mobileInspector, setMobileInspector] = useState(false)
  const requestGeneration = useRef(0),
    fileGeneration = useRef(0),
    viewGeneration = useRef(0),
    sourceGeneration = useRef(0),
    mounted = useRef(true)
  const [chartX, setChartX] = useState(''),
    [chartY, setChartY] = useState(''),
    [chartType, setChartType] = useState('bar')
  const chart = useRef<SVGSVGElement>(null)
  const selectedRows = useMemo(() => {
    const rows = new Map(table?.rows.map((row) => [row.id, row]) || [])
    return rowIds.flatMap((id) => {
      const row = rows.get(id)
      return row ? [row] : []
    })
  }, [table, rowIds])
  const columns = table?.columns.filter((column) => visibleColumns.includes(column.id)) || []
  const pageCount = Math.max(1, Math.ceil(selectedRows.length / 100)),
    currentPage = Math.min(page, pageCount)
  const commit = useCallback((next: StudioTable, reset = false) => {
    const previous = tableRef.current
    if (reset) {
      past.current = []
      future.current = []
    } else {
      if (previous) past.current = [...past.current.slice(-9), previous]
      future.current = []
    }
    tableRef.current = next
    setTable(next)
    setHistoryVersion((value) => value + 1)
  }, [])
  const openSource = useCallback(
    async (text: string, name?: string) => {
      const generation = ++requestGeneration.current
      ++sourceGeneration.current
      setError('')
      setBusy(true)
      try {
        if (csv) {
          const result = await run<StudioTable>({ kind: 'csv-parse', text, delimiter })
          if (!mounted.current || requestGeneration.current !== generation) return
          commit(result, true)
          setVisibleColumns(result.columns.slice(0, 30).map((column) => column.id))
          setSelectedColumn(result.columns[0]?.id || '')
          setSecondColumn(result.columns[1]?.id || '')
          setChartX(result.columns[0]?.id || '')
          setChartY(result.columns[1]?.id || '')
          setQuery('')
          setSort('')
          setPage(1)
          setView('table')
        } else {
          const result = await run<StudioValue>({ kind: 'json-parse', text })
          if (!mounted.current || requestGeneration.current !== generation) return
          setValue(result)
          setOutput('')
          setTreeEpoch((value) => value + 1)
        }
        setSource(text)
        if (name) setFilename(name)
      } catch (error) {
        if (mounted.current && requestGeneration.current === generation)
          setError(error instanceof Error ? error.message : 'Could not open the data.')
      } finally {
        if (mounted.current && requestGeneration.current === generation) setBusy(false)
      }
    },
    [commit, csv, delimiter, run],
  )
  const openFiles = useCallback(
    async (files: File[]) => {
      const generation = ++fileGeneration.current
      const file = files[0]
      if (!file) return
      if (files.length > 1) {
        setError('Open one data file at a time.')
        return
      }
      if (file.size > STUDIO_MAX_BYTES) {
        setError('Open a file below 32 MB.')
        return
      }
      try {
        const text = await file.text()
        if (mounted.current && generation === fileGeneration.current)
          await openSource(text, file.name)
      } catch (error) {
        if (mounted.current) setError((error as Error).message)
      }
    },
    [openSource],
  )
  const currentOpen = useRef(openFiles)
  currentOpen.current = openFiles
  useEffect(() => {
    mounted.current = true
    const files = takeKitFiles(kit.slug)
    if (files.length) void currentOpen.current(files)
    return () => {
      mounted.current = false
    }
  }, [kit.slug])
  useEffect(() => {
    if (!table) return
    const generation = ++viewGeneration.current
    const timeout = setTimeout(() => {
      void run<{ ids: string[]; profile: Profile }>({
        kind: 'csv-view',
        table,
        selection: { query, column: filterColumn, sort, descending },
      })
        .then((result) => {
          if (mounted.current && generation === viewGeneration.current) {
            setRowIds(result.ids)
            setProfile(result.profile)
          }
        })
        .catch((error) => {
          if (mounted.current && generation === viewGeneration.current) setError(error.message)
        })
    }, 150)
    return () => clearTimeout(timeout)
  }, [table, query, filterColumn, sort, descending, run])
  useEffect(() => {
    const generation = ++sourceGeneration.current
    if (csv || !source.trim()) {
      if (!csv) setValue(undefined)
      return
    }
    const timer = setTimeout(() => {
      void run<StudioValue>({ kind: 'json-parse', text: source })
        .then((result) => {
          if (mounted.current && generation === sourceGeneration.current) {
            setValue(result)
            setError('')
          }
        })
        .catch((error) => {
          if (mounted.current && generation === sourceGeneration.current) {
            setValue(undefined)
            setError(error.message)
          }
        })
    }, 350)
    return () => clearTimeout(timer)
  }, [source, csv, run])
  useEffect(() => {
    onStatusChange?.(
      busy
        ? 'Processing locally…'
        : csv
          ? table
            ? `${table.rows.length.toLocaleString()} rows · ${table.columns.length} columns`
            : 'Open a CSV to begin'
          : value === undefined
            ? 'Enter JSON to begin'
            : 'Valid JSON · Processed locally',
    )
  }, [table, value, csv, busy, onStatusChange])
  const operation = async (operation: TableOperation) => {
    if (!table || busy) return
    const generation = ++requestGeneration.current
    setBusy(true)
    setError('')
    try {
      const result = await run<StudioTable>({ kind: 'csv-operation', table, operation })
      if (mounted.current && generation === requestGeneration.current) {
        commit(result)
        setVisibleColumns((ids) =>
          result.columns
            .filter(
              (column) =>
                ids.includes(column.id) || !table.columns.some((item) => item.id === column.id),
            )
            .map((column) => column.id),
        )
        setPage(1)
      }
    } catch (error) {
      if (mounted.current && generation === requestGeneration.current)
        setError((error as Error).message)
    } finally {
      if (mounted.current && generation === requestGeneration.current) setBusy(false)
    }
  }
  const exportData = async (copy = false) => {
    setError('')
    setBusy(true)
    try {
      const result =
        csv && table
          ? await run<string>({
              kind: 'csv-export',
              table,
              format: exportFormat,
              selection: exportFiltered
                ? { query, column: filterColumn, sort, descending }
                : undefined,
              columns: visibleColumns,
              safeSpreadsheet,
            })
          : output || source
      if (!result) throw new Error('There is no data to export.')
      if (copy) {
        await navigator.clipboard.writeText(result)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      } else
        saveText(
          result,
          filename.replace(/\.[^.]+$/, '') +
            '.' +
            (csv ? exportFormat : output ? outputFormat : 'json'),
        )
    } catch (error) {
      if (mounted.current) setError((error as Error).message)
    } finally {
      if (mounted.current) setBusy(false)
    }
  }
  const jsonOperation = async (
    operation: Extract<DataStudioRequest, { kind: 'json-convert' }>['operation'],
  ) => {
    setError('')
    setBusy(true)
    try {
      const result = await run<string>({
        kind: 'json-convert',
        text: source,
        operation,
        path: jsonPath,
      })
      if (!mounted.current) return
      if (operation === 'format' || operation === 'minify' || operation === 'sort') {
        setSource(result)
        setOutput('')
      } else {
        setOutput(result)
        setOutputFormat(
          operation === 'yaml'
            ? 'yaml'
            : operation === 'csv'
              ? 'csv'
              : operation === 'typescript'
                ? 'ts'
                : 'json',
        )
        setJsonView('output')
      }
    } catch (error) {
      if (mounted.current) setError((error as Error).message)
    } finally {
      if (mounted.current) setBusy(false)
    }
  }
  const editCell = (rowId: string, columnId: string, value: string) => {
    const current = tableRef.current
    if (!current || busy) return
    const index = current.columns.findIndex((column) => column.id === columnId)
    const original = current.rows.find((row) => row.id === rowId)
    if (!original || original.values[index] === value) return
    commit({
      ...current,
      rows: current.rows.map((row) =>
        row.id === rowId
          ? { ...row, values: row.values.map((item, n) => (n === index ? value : item)) }
          : row,
      ),
    })
  }
  const undoTable = (redo = false) => {
    if (busy) return
    const from = redo ? future : past,
      to = redo ? past : future
    const next = from.current.pop(),
      current = tableRef.current
    if (!next || !current) return
    to.current.push(current)
    tableRef.current = next
    setTable(next)
    setHistoryVersion((value) => value + 1)
    setVisibleColumns(next.columns.map((column) => column.id))
    setPage(1)
  }
  const activeColumns = table?.columns || []
  const columnSelect = (
    value: string,
    onChange: (value: string) => void,
    label: string,
    empty = false,
  ) => (
    <label className={styles.field}>
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {empty && <option value="">All columns</option>}
        {activeColumns.map((column) => (
          <option key={column.id} value={column.id}>
            {column.name}
          </option>
        ))}
      </select>
    </label>
  )
  const header = (
    <div className={styles.header}>
      <button onClick={() => picker.current?.click()} disabled={busy}>
        <FacetedGlyph kind="folder" size={13} /> Open
      </button>
      <button onClick={() => void exportData(true)} disabled={busy || !(csv ? table : source)}>
        <FacetedGlyph kind="copy" size={13} />
        {copied ? 'Copied' : 'Copy'}
      </button>
      <button
        className={styles.primary}
        onClick={() => void exportData()}
        disabled={busy || !(csv ? table : source)}
      >
        <FacetedGlyph kind="download" size={13} /> Export
      </button>
    </div>
  )
  return (
    <div
      className={styles.workspace}
      aria-label={`${kit.name} data workspace`}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault()
        if (event.dataTransfer.files.length) void openFiles(Array.from(event.dataTransfer.files))
      }}
    >
      <input
        ref={picker}
        type="file"
        hidden
        accept={
          csv ? '.csv,.tsv,text/csv,text/tab-separated-values' : '.json,application/json,text/plain'
        }
        onChange={(event) => {
          void openFiles(Array.from(event.target.files || []))
          event.target.value = ''
        }}
      />
      {toolbarTarget ? createPortal(header, toolbarTarget) : header}
      {error && (
        <p className={styles.error} role="alert">
          {error}
          <button aria-label="Dismiss data error" onClick={() => setError('')}>
            ×
          </button>
        </p>
      )}
      <div className={styles.toolbar}>
        {csv ? (
          <>
            <div className={styles.tabs}>
              {(['table', 'profile', 'chart', 'source'] as const).map((tab) => (
                <button
                  key={tab}
                  aria-pressed={view === tab}
                  disabled={busy}
                  onClick={async () => {
                    try {
                      if (tab === 'source' && table) {
                        setSource(
                          await run<string>({
                            kind: 'csv-export',
                            table,
                            format: 'csv',
                            safeSpreadsheet: false,
                          }),
                        )
                      }
                      setView(tab)
                    } catch (error) {
                      if (mounted.current) setError((error as Error).message)
                    }
                  }}
                >
                  {tab.charAt(0).toUpperCase() + tab.slice(1)}
                </button>
              ))}
            </div>
            <button disabled={busy || !past.current.length} onClick={() => undoTable()}>
              ↶ Undo
            </button>
            <button disabled={busy || !future.current.length} onClick={() => undoTable(true)}>
              ↷ Redo
            </button>
          </>
        ) : (
          <>
            <div className={styles.tabs}>
              {(['split', 'source', 'tree', 'output'] as const).map((tab) => (
                <button key={tab} aria-pressed={jsonView === tab} onClick={() => setJsonView(tab)}>
                  {tab.charAt(0).toUpperCase() + tab.slice(1)}
                </button>
              ))}
            </div>
            <button disabled={busy || !source} onClick={() => void jsonOperation('format')}>
              Format
            </button>
            <button disabled={busy || !source} onClick={() => void jsonOperation('minify')}>
              Minify
            </button>
            <button disabled={busy || !source} onClick={() => void jsonOperation('sort')}>
              Sort keys
            </button>
            <span className={styles.muted}>
              {value !== undefined ? '✓ Valid JSON' : 'JSON source'}
            </span>
          </>
        )}
        <button
          className={styles.inspectorToggle}
          aria-pressed={mobileInspector}
          onClick={() => setMobileInspector((value) => !value)}
        >
          Options
        </button>
      </div>
      <div className={styles.body}>
        <div className={styles.main}>
          {csv ? (
            !table && view !== 'source' ? (
              <div className={styles.empty}>
                <FacetedGlyph kind="database" size={48} />
                <h2>Open a CSV to explore</h2>
                <p>Edit cells, filter, sort, clean columns and convert your table locally.</p>
                <button className={styles.primary} onClick={() => picker.current?.click()}>
                  Choose CSV file
                </button>
                <button
                  className={styles.button}
                  onClick={() => {
                    setView('source')
                    setSource('')
                  }}
                >
                  Paste CSV
                </button>
                <button
                  className={styles.button}
                  onClick={() => void openSource(sampleCsv, 'sample.csv')}
                >
                  Try sample data
                </button>
              </div>
            ) : view === 'source' ? (
              <div className={styles.sourcePane}>
                <label>
                  CSV source
                  <textarea
                    aria-label="CSV source"
                    value={source}
                    onChange={(event) => setSource(event.target.value)}
                    spellCheck={false}
                    placeholder="Paste comma-separated values with a header row"
                  />
                </label>
                <button
                  className={styles.primary}
                  disabled={busy}
                  onClick={() => void openSource(source)}
                >
                  Load table
                </button>
              </div>
            ) : view === 'profile' ? (
              <div className={styles.scroll}>
                <h2 className={styles.sectionHeading}>Column profile</h2>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      {['Column', 'Type', 'Missing', 'Unique', 'Min', 'Max', 'Mean'].map(
                        (value) => (
                          <th key={value}>{value}</th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {profile.map((item) => (
                      <tr key={item.id}>
                        <th>{item.name}</th>
                        <td>{item.type}</td>
                        <td>{item.missing}</td>
                        <td>{item.unique}</td>
                        <td>{item.min ?? '—'}</td>
                        <td>{item.max ?? '—'}</td>
                        <td>{item.mean === undefined ? '—' : Number(item.mean.toFixed(4))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : view === 'chart' ? (
              <div className={styles.scroll}>
                <div className={styles.inlineFields}>
                  {columnSelect(chartX, setChartX, 'Labels')}
                  {columnSelect(chartY, setChartY, 'Values')}
                  <label className={styles.field}>
                    Chart type
                    <select
                      value={chartType}
                      onChange={(event) => setChartType(event.target.value)}
                    >
                      <option value="bar">Bar</option>
                      <option value="line">Line</option>
                    </select>
                  </label>
                  <button
                    className={styles.button}
                    onClick={() => {
                      if (chart.current)
                        saveText(
                          new XMLSerializer().serializeToString(chart.current),
                          'chart.svg',
                          'image/svg+xml',
                        )
                    }}
                  >
                    Download SVG
                  </button>
                </div>
                <StudioChart
                  refElement={chart}
                  table={table!}
                  rows={selectedRows}
                  x={chartX}
                  y={chartY}
                  type={chartType}
                />
              </div>
            ) : (
              <>
                <div className={styles.filterRow}>
                  <input
                    type="search"
                    aria-label="Search table"
                    placeholder="Filter rows…"
                    value={query}
                    onChange={(event) => {
                      setQuery(event.target.value)
                      setPage(1)
                    }}
                  />
                  {columnSelect(
                    filterColumn,
                    (value) => {
                      setFilterColumn(value)
                      setPage(1)
                    },
                    'Search in',
                    true,
                  )}
                  {columnSelect(
                    sort,
                    (value) => {
                      setSort(value)
                      setPage(1)
                    },
                    'Sort by',
                    true,
                  )}
                  <label className={styles.checkbox}>
                    <input
                      type="checkbox"
                      checked={descending}
                      onChange={(event) => {
                        setDescending(event.target.checked)
                        setPage(1)
                      }}
                    />
                    Descending
                  </label>
                </div>
                <div className={styles.tableScroll}>
                  <table className={styles.table}>
                    <caption className="sr-only">Editable CSV table</caption>
                    <thead>
                      <tr>
                        <th className={styles.rowNumber}>#</th>
                        {columns.map((column) => (
                          <th key={column.id}>
                            <input
                              disabled={busy}
                              aria-label={`Rename column ${column.name}`}
                              defaultValue={column.name}
                              key={column.name}
                              onBlur={(event) => {
                                const current = tableRef.current
                                if (current && event.target.value !== column.name)
                                  commit({
                                    ...current,
                                    columns: current.columns.map((item) =>
                                      item.id === column.id
                                        ? { ...item, name: event.target.value }
                                        : item,
                                    ),
                                  })
                              }}
                            />
                          </th>
                        ))}
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedRows
                        .slice((currentPage - 1) * 100, currentPage * 100)
                        .map((row, index) => (
                          <tr key={row.id}>
                            <th className={styles.rowNumber}>
                              {(currentPage - 1) * 100 + index + 1}
                            </th>
                            {columns.map((column) => {
                              const value =
                                row.values[
                                  table!.columns.findIndex((item) => item.id === column.id)
                                ] || ''
                              return (
                                <td key={column.id}>
                                  <input
                                    disabled={busy}
                                    aria-label={`Row ${(currentPage - 1) * 100 + index + 1}, ${column.name}`}
                                    defaultValue={value}
                                    key={`${row.id}-${column.id}-${value}`}
                                    onBlur={(event) =>
                                      editCell(row.id, column.id, event.target.value)
                                    }
                                    onKeyDown={(event) => {
                                      if (event.key === 'Enter') event.currentTarget.blur()
                                    }}
                                  />
                                </td>
                              )
                            })}
                            <td>
                              <button
                                disabled={busy}
                                aria-label={`Delete row ${(currentPage - 1) * 100 + index + 1}`}
                                onClick={() =>
                                  commit({
                                    ...table!,
                                    rows: table!.rows.filter((item) => item.id !== row.id),
                                  })
                                }
                              >
                                ×
                              </button>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                  {!selectedRows.length && (
                    <p className={styles.note}>No rows match the current filter.</p>
                  )}
                </div>
                <div className={styles.pagination}>
                  <button disabled={currentPage <= 1} onClick={() => setPage((value) => value - 1)}>
                    Previous
                  </button>
                  <span>
                    {selectedRows.length.toLocaleString()} rows · Page {currentPage} of {pageCount}
                  </span>
                  <button
                    disabled={currentPage >= pageCount}
                    onClick={() => setPage((value) => value + 1)}
                  >
                    Next
                  </button>
                  <button
                    disabled={busy || table!.rows.length >= 100000}
                    onClick={() => {
                      commit({
                        ...table!,
                        rows: [
                          ...table!.rows,
                          { id: crypto.randomUUID(), values: table!.columns.map(() => '') },
                        ],
                      })
                      setQuery('')
                      setPage(Math.ceil((table!.rows.length + 1) / 100))
                    }}
                  >
                    + Row
                  </button>
                </div>
              </>
            )
          ) : (
            <div className={`${styles.jsonPanels} ${jsonView === 'split' ? styles.split : ''}`}>
              {(jsonView === 'split' || jsonView === 'source') && (
                <label className={styles.jsonSource}>
                  JSON source
                  <textarea
                    aria-label="JSON source"
                    value={source}
                    spellCheck={false}
                    placeholder="Paste JSON here, open a file, or try the sample."
                    onChange={(event) => {
                      setSource(event.target.value)
                      setOutput('')
                    }}
                  />
                  {!source && (
                    <button
                      className={styles.button}
                      onClick={() => void openSource(sampleJson, 'sample.json')}
                    >
                      Try sample JSON
                    </button>
                  )}
                </label>
              )}
              {(jsonView === 'tree' || jsonView === 'split') && (
                <div className={styles.treePane}>
                  <div className={styles.treeToolbar}>
                    <input
                      type="search"
                      aria-label="Search JSON keys and values"
                      value={treeSearch}
                      onChange={(event) => setTreeSearch(event.target.value)}
                      placeholder="Find keys and values…"
                    />
                    <button
                      onClick={() => {
                        setExpanded((value) => !value)
                        setTreeEpoch((value) => value + 1)
                      }}
                    >
                      {expanded ? 'Collapse' : 'Expand'} tree
                    </button>
                  </div>
                  {value !== undefined ? (
                    <JsonTree
                      key={treeEpoch}
                      value={value}
                      search={treeSearch}
                      expand={expanded}
                      onChange={(path, next) => {
                        try {
                          setSource(JSON.stringify(replaceStudioJson(value, path, next), null, 2))
                          setOutput('')
                        } catch (error) {
                          setError((error as Error).message)
                        }
                      }}
                    />
                  ) : (
                    <p className={styles.note}>Valid JSON appears here as an editable tree.</p>
                  )}
                </div>
              )}
              {jsonView === 'output' && (
                <label className={styles.jsonSource}>
                  Conversion output
                  <textarea
                    aria-label="JSON conversion output"
                    value={output}
                    readOnly
                    spellCheck={false}
                  />
                  <p className={styles.note}>
                    Export and Copy use this conversion output while it is present.
                  </p>
                </label>
              )}
            </div>
          )}
        </div>
        <aside
          className={`${styles.inspector} ${mobileInspector ? styles.inspectorOpen : ''}`}
          aria-label="Data workspace options"
        >
          <button className={styles.inspectorClose} onClick={() => setMobileInspector(false)}>
            Close options
          </button>
          {csv ? (
            <>
              <section>
                <h3>Open options</h3>
                <label className={styles.field}>
                  Input delimiter
                  <select value={delimiter} onChange={(event) => setDelimiter(event.target.value)}>
                    <option value="">Auto detect</option>
                    <option value=",">Comma</option>
                    <option value=";">Semicolon</option>
                    <option value={'\t'}>Tab</option>
                    <option value="|">Pipe</option>
                  </select>
                </label>
              </section>
              {table && (
                <>
                  <section>
                    <h3>Clean data</h3>
                    {(
                      ['trim', 'deduplicate', 'remove-empty-rows', 'remove-empty-columns'] as const
                    ).map((kind) => (
                      <button
                        className={styles.button}
                        key={kind}
                        disabled={busy}
                        onClick={() => void operation({ kind })}
                      >
                        {kind === 'trim'
                          ? 'Trim whitespace'
                          : kind === 'deduplicate'
                            ? 'Remove duplicate rows'
                            : kind === 'remove-empty-rows'
                              ? 'Remove empty rows'
                              : 'Remove empty columns'}
                      </button>
                    ))}
                    {columnSelect(selectedColumn, setSelectedColumn, 'Column')}
                    <label className={styles.field}>
                      Fill missing values
                      <input
                        value={fillValue}
                        onChange={(event) => setFillValue(event.target.value)}
                      />
                    </label>
                    <button
                      className={styles.button}
                      disabled={busy}
                      onClick={() =>
                        void operation({ kind: 'fill', column: selectedColumn, value: fillValue })
                      }
                    >
                      Fill empty cells
                    </button>
                    <label className={styles.field}>
                      Separator
                      <input
                        value={separator}
                        onChange={(event) => setSeparator(event.target.value)}
                      />
                    </label>
                    <button
                      className={styles.button}
                      disabled={busy}
                      onClick={() =>
                        void operation({ kind: 'split', column: selectedColumn, separator })
                      }
                    >
                      Split column
                    </button>
                    {columnSelect(secondColumn, setSecondColumn, 'Second column')}
                    <button
                      className={styles.button}
                      disabled={busy}
                      onClick={() =>
                        void operation({
                          kind: 'merge',
                          columns: [selectedColumn, secondColumn],
                          separator,
                          name: 'Merged',
                        })
                      }
                    >
                      Merge columns
                    </button>
                  </section>
                  <section>
                    <h3>Visible / export columns</h3>
                    {table.columns.map((column) => (
                      <label key={column.id} className={styles.checkbox}>
                        <input
                          type="checkbox"
                          checked={visibleColumns.includes(column.id)}
                          onChange={(event) =>
                            setVisibleColumns((ids) =>
                              event.target.checked
                                ? [...ids, column.id]
                                : ids.filter((id) => id !== column.id),
                            )
                          }
                        />
                        {column.name}
                      </label>
                    ))}
                    <button
                      className={styles.button}
                      disabled={busy || table.columns.length >= 250}
                      onClick={() => {
                        const name = window.prompt(
                          'Column name',
                          `Column ${table.columns.length + 1}`,
                        )
                        if (name !== null && table.columns.length < 250) {
                          const column = { id: crypto.randomUUID(), name: name || 'Column' }
                          commit({
                            ...table,
                            columns: [...table.columns, column],
                            rows: table.rows.map((row) => ({
                              ...row,
                              values: [...row.values, ''],
                            })),
                          })
                          setVisibleColumns((ids) => [...ids, column.id])
                        }
                      }}
                    >
                      + Column
                    </button>
                    <button
                      className={styles.button}
                      disabled={busy || table.columns.length <= 1}
                      onClick={() => {
                        if (table.columns.length > 1 && selectedColumn) {
                          const index = table.columns.findIndex(
                            (column) => column.id === selectedColumn,
                          )
                          commit({
                            ...table,
                            columns: table.columns.filter((column) => column.id !== selectedColumn),
                            rows: table.rows.map((row) => ({
                              ...row,
                              values: row.values.filter((_, n) => n !== index),
                            })),
                          })
                          setVisibleColumns((ids) => ids.filter((id) => id !== selectedColumn))
                          setSelectedColumn(
                            table.columns.find((column) => column.id !== selectedColumn)?.id || '',
                          )
                        }
                      }}
                    >
                      Delete selected column
                    </button>
                  </section>
                  <section>
                    <h3>Export</h3>
                    <label className={styles.field}>
                      Format
                      <select
                        value={exportFormat}
                        onChange={(event) =>
                          setExportFormat(event.target.value as typeof exportFormat)
                        }
                      >
                        <option value="csv">CSV</option>
                        <option value="tsv">TSV</option>
                        <option value="json">JSON</option>
                        <option value="sql">SQL inserts</option>
                      </select>
                    </label>
                    <label className={styles.checkbox}>
                      <input
                        type="checkbox"
                        checked={exportFiltered}
                        onChange={(event) => setExportFiltered(event.target.checked)}
                      />
                      Export filtered rows
                    </label>
                    <label className={styles.checkbox}>
                      <input
                        type="checkbox"
                        checked={safeSpreadsheet}
                        onChange={(event) => setSafeSpreadsheet(event.target.checked)}
                      />
                      Protect spreadsheet formulas
                    </label>
                    <p className={styles.note}>
                      Formula protection prefixes values starting with spreadsheet formula
                      characters. Uncheck to keep them unchanged.
                    </p>
                  </section>
                </>
              )}
            </>
          ) : (
            <>
              <section>
                <h3>Convert JSON</h3>
                {(['yaml', 'csv', 'schema', 'typescript', 'flatten'] as const).map((operation) => (
                  <button
                    className={styles.button}
                    disabled={busy || !source}
                    key={operation}
                    onClick={() => void jsonOperation(operation)}
                  >
                    {operation === 'schema'
                      ? 'Infer JSON Schema'
                      : operation === 'typescript'
                        ? 'Generate TypeScript'
                        : operation === 'flatten'
                          ? 'Flatten JSON'
                          : `Convert to ${operation.toUpperCase()}`}
                  </button>
                ))}
                <label className={styles.field}>
                  JSONPath query
                  <input
                    value={jsonPath}
                    onChange={(event) => setJsonPath(event.target.value)}
                    placeholder="$.tools[*].name"
                  />
                </label>
                <button
                  className={styles.button}
                  disabled={busy || !source}
                  onClick={() => void jsonOperation('path')}
                >
                  Run JSONPath
                </button>
                <p className={styles.note}>
                  Queries run locally with expression evaluation disabled.
                </p>
              </section>
              <section>
                <h3>Validation</h3>
                <p className={styles.note}>
                  {value === undefined
                    ? 'Enter valid JSON to explore its structure.'
                    : Array.isArray(value)
                      ? `${value.length.toLocaleString()} array items`
                      : value && typeof value === 'object'
                        ? `${Object.keys(value).length.toLocaleString()} root keys`
                        : `Root value: ${value === null ? 'null' : typeof value}`}
                </p>
                <p className={styles.note}>
                  Schema generation infers a schema from the current sample. It does not validate
                  against a supplied schema.
                </p>
              </section>
            </>
          )}
          <section>
            <p className={styles.note}>
              Files and edits stay on this device. Opening another file replaces the current
              workspace.
            </p>
          </section>
        </aside>
      </div>
      <div className={styles.status}>
        {busy
          ? 'Processing in a background worker…'
          : csv && table
            ? `${table.rows.length.toLocaleString()} rows · ${table.columns.length} columns · ${historyVersion ? 'Editable' : 'Ready'}`
            : 'Local workspace'}
        <span>{filename}</span>
      </div>
    </div>
  )
}

function StudioChart({
  table,
  rows,
  x,
  y,
  type,
  refElement,
}: {
  table: StudioTable
  rows: StudioRow[]
  x: string
  y: string
  type: string
  refElement: React.RefObject<SVGSVGElement>
}) {
  const xIndex = table.columns.findIndex((column) => column.id === x),
    yIndex = table.columns.findIndex((column) => column.id === y)
  const values = rows.slice(0, 100).map((row) => Number(row.values[yIndex]))
  if (
    xIndex < 0 ||
    yIndex < 0 ||
    !values.length ||
    values.some((value, index) => !Number.isFinite(value) || !rows[index]?.values[yIndex]?.trim())
  )
    return (
      <p className={styles.note}>
        Choose a label column and a numeric value column to draw a chart.
      </p>
    )
  const maximum = Math.max(...values, 0),
    minimum = Math.min(...values, 0),
    range = maximum - minimum || 1
  const plotY = (value: number) => 320 - ((value - minimum) * 260) / range
  const step = 620 / Math.max(1, values.length),
    baseline = plotY(0)
  return (
    <>
      <p className={styles.note}>Chart previews the first {values.length} filtered rows.</p>
      <svg
        ref={refElement}
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 760 400"
        className={styles.chart}
        role="img"
        aria-label={`${type} chart of ${table.columns[yIndex]?.name}`}
      >
        <rect width="760" height="400" fill="#ffffff" />
        <line x1="70" y1={baseline} x2="700" y2={baseline} stroke="#94a3b8" />
        <text x="8" y="60" fill="#475569" fontSize="12">
          {Number(maximum.toFixed(2))}
        </text>
        <text x="8" y="320" fill="#475569" fontSize="12">
          {Number(minimum.toFixed(2))}
        </text>
        {type === 'line' && (
          <polyline
            fill="none"
            stroke="#ff6b00"
            strokeWidth="3"
            points={values
              .map((value, index) => `${70 + step * (index + 0.5)},${plotY(value)}`)
              .join(' ')}
          />
        )}
        {values.map((value, index) => (
          <g key={index}>
            {type === 'bar' ? (
              <rect
                x={70 + step * index + step * 0.1}
                y={Math.min(baseline, plotY(value))}
                width={Math.max(1, step * 0.8)}
                height={Math.max(1, Math.abs(plotY(value) - baseline))}
                fill="#ff6b00"
              >
                <title>
                  {rows[index]?.values[xIndex]}: {value}
                </title>
              </rect>
            ) : (
              <circle cx={70 + step * (index + 0.5)} cy={plotY(value)} r={3} fill="#ff6b00">
                <title>
                  {rows[index]?.values[xIndex]}: {value}
                </title>
              </circle>
            )}
            {(values.length <= 12 || index % Math.ceil(values.length / 12) === 0) && (
              <text
                x={70 + step * (index + 0.5)}
                y="345"
                transform={`rotate(30 ${70 + step * (index + 0.5)} 345)`}
                fontSize="10"
                fill="#475569"
              >
                {rows[index]?.values[xIndex]?.slice(0, 18)}
              </text>
            )}
          </g>
        ))}
      </svg>
    </>
  )
}
