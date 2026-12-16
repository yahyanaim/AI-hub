'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { takeKitFiles } from '@/lib/kits/file-handoff'
import { JellyDropStage, jellyStageStyles } from '../JellyDropStage'
import {
  cellRef,
  colIndexToLetter,
  evaluateSheet,
  makeEmptyGrid,
  normalizeGrid,
  readWorkbook,
  sheetToCsv,
  workbookToHtml,
  writeXlsx,
  type CellStyle,
  type WorkbookData,
} from '@/lib/kits/office/xlsx'
import styles from './office.module.css'

const TEMPLATES: Record<string, WorkbookData> = {
  budget: {
    title: 'Monthly-Budget',
    sheets: [
      {
        name: 'Budget',
        rows: [
          ['Category', 'Planned ($)', 'Actual ($)', 'Difference', 'Status'],
          ['Rent & Utilities', '950', '950', '=B2-C2', '=IF(D2>=0,"On Track","Over")'],
          ['Groceries & Food', '420', '385', '=B3-C3', '=IF(D3>=0,"On Track","Over")'],
          ['Transport', '150', '165', '=B4-C4', '=IF(D4>=0,"On Track","Over")'],
          ['Internet & Cloud', '85', '85', '=B5-C5', '=IF(D5>=0,"On Track","Over")'],
          ['Learning & Tools', '120', '90', '=B6-C6', '=IF(D6>=0,"On Track","Over")'],
          ['Total', '=SUM(B2:B6)', '=SUM(C2:C6)', '=SUM(D2:D6)', '=IF(D7>=0,"Saved","Deficit")'],
          ['Average', '=AVERAGE(B2:B6)', '=AVERAGE(C2:C6)', '=AVERAGE(D2:D6)', ''],
        ],
        styles: {
          A1: { bold: true }, B1: { bold: true, align: 'right' }, C1: { bold: true, align: 'right' },
          D1: { bold: true, align: 'right' }, E1: { bold: true, align: 'center' },
          A7: { bold: true }, B7: { bold: true, align: 'right' }, C7: { bold: true, align: 'right' },
          D7: { bold: true, align: 'right' }, E7: { bold: true, align: 'center' },
        },
      },
    ],
  },
  invoice: {
    title: 'Client-Invoice-Sheet',
    sheets: [
      {
        name: 'Invoice',
        rows: [
          ['Item', 'Qty', 'Unit Price', 'Line Total'],
          ['UI/UX Design Package', '1', '650', '=B2*C2'],
          ['Frontend Development (hrs)', '18', '45', '=B3*C3'],
          ['SEO & Performance Audit', '1', '240', '=B4*C4'],
          ['', '', 'Subtotal', '=SUM(D2:D4)'],
          ['', '', 'Tax (20%)', '=ROUND(D5*0.2,2)'],
          ['', '', 'Grand Total', '=D5+D6'],
        ],
        styles: {
          A1: { bold: true }, B1: { bold: true, align: 'right' }, C1: { bold: true, align: 'right' }, D1: { bold: true, align: 'right' },
          C7: { bold: true }, D7: { bold: true, align: 'right' },
        },
      },
    ],
  },
  blank: {
    title: 'Untitled-Spreadsheet',
    sheets: [{ name: 'Sheet1', rows: makeEmptyGrid(20, 8) }],
  },
}

function padForEditing(wb: WorkbookData): WorkbookData {
  return {
    ...wb,
    sheets: wb.sheets.map((s) => ({
      ...s,
      rows: normalizeGrid(s.rows, Math.max(20, s.rows.length + 4), Math.max(8, (s.rows[0]?.length ?? 0) + 2)),
    })),
  }
}

export function SpreadsheetEditorWorkbench({
  toolbarTarget,
  onStatusChange,
  onSwitchCraft,
}: {
  toolbarTarget?: HTMLElement | null
  onStatusChange?: (status: string) => void
  onSwitchCraft?: () => void
}) {
  const [opened, setOpened] = useState(false)
  const [workbook, setWorkbook] = useState<WorkbookData>(() => padForEditing(TEMPLATES.budget!))
  const [sheetIdx, setSheetIdx] = useState(0)
  const [selected, setSelected] = useState<{ r: number; c: number }>({ r: 0, c: 0 })
  const [editing, setEditing] = useState(false)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  const sheet = workbook.sheets[sheetIdx] ?? workbook.sheets[0]!
  const evaluated = useMemo(() => evaluateSheet(sheet), [sheet])

  const selectedRef = cellRef(selected.r, selected.c)
  const selectedRaw = sheet.rows[selected.r]?.[selected.c] ?? ''
  const selectedStyle = sheet.styles?.[selectedRef] ?? {}

  const openSpreadsheet = useCallback(async (file: File) => {
    setError('')
    try {
      const wb = await readWorkbook(file)
      setWorkbook(padForEditing(wb))
      setOpened(true)
      setSheetIdx(0)
      setSelected({ r: 0, c: 0 })
      setEditing(false)
      onStatusChange?.(`Opened ${file.name} (${wb.sheets.length} sheet${wb.sheets.length > 1 ? 's' : ''})`)
    } catch (err) {
      setError((err as Error).message)
    }
  }, [onStatusChange])

  useEffect(() => {
    const incoming = takeKitFiles('spreadsheet-editor')
    if (incoming.length) void openSpreadsheet(incoming[0]!)
  }, [openSpreadsheet])

  function updateCell(r: number, c: number, value: string) {
    setWorkbook((prev) => {
      const sheets = prev.sheets.slice()
      const cur = sheets[sheetIdx]!
      const rows = cur.rows.map((row, ri) => (ri === r ? row.map((v, ci) => (ci === c ? value : v)) : row))
      sheets[sheetIdx] = { ...cur, rows }
      return { ...prev, sheets }
    })
  }

  function toggleStyle(patch: Partial<CellStyle>) {
    setWorkbook((prev) => {
      const sheets = prev.sheets.slice()
      const cur = sheets[sheetIdx]!
      const prevStyle = cur.styles?.[selectedRef] ?? {}
      sheets[sheetIdx] = {
        ...cur,
        styles: { ...(cur.styles ?? {}), [selectedRef]: { ...prevStyle, ...patch } },
      }
      return { ...prev, sheets }
    })
  }

  function addRow() {
    setWorkbook((prev) => {
      const sheets = prev.sheets.slice()
      const cur = sheets[sheetIdx]!
      const cols = cur.rows[0]?.length ?? 8
      sheets[sheetIdx] = { ...cur, rows: [...cur.rows, Array.from({ length: cols }, () => '')] }
      return { ...prev, sheets }
    })
  }

  function deleteSelectedRow() {
    if (sheet.rows.length <= 2) return
    setWorkbook((prev) => {
      const sheets = prev.sheets.slice()
      const cur = sheets[sheetIdx]!
      const nextRows = cur.rows.filter((_, ri) => ri !== selected.r)
      sheets[sheetIdx] = { ...cur, rows: nextRows }
      return { ...prev, sheets }
    })
    setSelected((s) => ({ r: Math.max(0, Math.min(s.r, sheet.rows.length - 2)), c: s.c }))
  }

  function addColumn() {
    setWorkbook((prev) => {
      const sheets = prev.sheets.slice()
      const cur = sheets[sheetIdx]!
      sheets[sheetIdx] = { ...cur, rows: cur.rows.map((row) => [...row, '']) }
      return { ...prev, sheets }
    })
  }

  function deleteSelectedCol() {
    if ((sheet.rows[0]?.length ?? 0) <= 2) return
    setWorkbook((prev) => {
      const sheets = prev.sheets.slice()
      const cur = sheets[sheetIdx]!
      sheets[sheetIdx] = { ...cur, rows: cur.rows.map((row) => row.filter((_, ci) => ci !== selected.c)) }
      return { ...prev, sheets }
    })
    setSelected((s) => ({ r: s.r, c: Math.max(0, Math.min(s.c, (sheet.rows[0]?.length ?? 2) - 2)) }))
  }

  function sortBySelectedColumn(dir: 'asc' | 'desc') {
    setWorkbook((prev) => {
      const sheets = prev.sheets.slice()
      const cur = sheets[sheetIdx]!
      if (cur.rows.length <= 2) return prev
      const [header, ...body] = cur.rows
      const nonEmpty = body.filter((row) => row.some((cell) => cell.trim() !== ''))
      const empty = body.filter((row) => row.every((cell) => cell.trim() === ''))
      nonEmpty.sort((a, b) => {
        const av = a[selected.c] ?? ''
        const bv = b[selected.c] ?? ''
        const an = Number(av.replace(/[$,€£,\s]/g, ''))
        const bn = Number(bv.replace(/[$,€£,\s]/g, ''))
        const cmp =
          av.trim() !== '' && bv.trim() !== '' && Number.isFinite(an) && Number.isFinite(bn)
            ? an - bn
            : av.localeCompare(bv, undefined, { numeric: true })
        return dir === 'asc' ? cmp : -cmp
      })
      sheets[sheetIdx] = { ...cur, rows: [header!, ...nonEmpty, ...empty] }
      return { ...prev, sheets }
    })
    onStatusChange?.(`Sorted column ${colIndexToLetter(selected.c)} (${dir === 'asc' ? 'A→Z' : 'Z→A'})`)
  }

  function insertQuickFormula(fn: 'SUM' | 'AVERAGE' | 'COUNT') {
    const col = colIndexToLetter(selected.c)
    const endRow = Math.max(2, selected.r)
    const formula = `=${fn}(${col}2:${col}${endRow})`
    updateCell(selected.r, selected.c, formula)
    onStatusChange?.(`Inserted ${formula} in ${selectedRef}`)
  }

  function addSheet() {
    setWorkbook((prev) => ({
      ...prev,
      sheets: [...prev.sheets, { name: `Sheet${prev.sheets.length + 1}`, rows: makeEmptyGrid(20, 8) }],
    }))
    setSheetIdx(workbook.sheets.length)
    setSelected({ r: 0, c: 0 })
  }

  function exportXlsx() {
    const bytes = writeXlsx(workbook)
    const blob = new Blob([bytes.slice().buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${workbook.title || 'spreadsheet'}.xlsx`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    onStatusChange?.('Exported Excel (.xlsx) file locally')
  }

  function exportCsv() {
    const csv = sheetToCsv(sheet)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${workbook.title || 'spreadsheet'}-${sheet.name}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    onStatusChange?.('Exported CSV locally')
  }

  function printPdf() {
    const html = workbookToHtml(workbook)
    const win = window.open('', '_blank', 'width=960,height=720')
    if (!win) {
      setError('Allow pop-ups to print or save as PDF, or download .xlsx directly.')
      return
    }
    win.document.open()
    win.document.write(html)
    win.document.close()
    win.focus()
    setTimeout(() => win.print(), 250)
  }

  function formatDisplayValue(val: string, style?: CellStyle): string {
    if (style?.currency && val !== '' && Number.isFinite(Number(val))) {
      return `$${Number(val).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    }
    return val
  }

  function openTemplate(key: string) {
    const tpl = TEMPLATES[key]
    if (!tpl) return
    setWorkbook(padForEditing(tpl))
    setOpened(true)
    setSheetIdx(0)
    setSelected({ r: 0, c: 0 })
    setEditing(false)
    onStatusChange?.(`Loaded ${tpl.title} template`)
  }

  const headerBar = (
    <div className={styles.headerActions}>
      {onSwitchCraft && (
        <button
          type="button"
          className={styles.btn}
          onClick={onSwitchCraft}
          title="Switch to full GridCraft WASM engine"
        >
          <FacetedGlyph kind="cpu" size={13} />
          GridCraft Studio
        </button>
      )}
      <button type="button" className={styles.btn} onClick={() => fileInput.current?.click()}>
        <FacetedGlyph kind="folder" size={13} />
        Open .xlsx / .csv
      </button>
      <button type="button" className={styles.btnAccent} disabled={!opened} onClick={exportXlsx}>
        <FacetedGlyph kind="download" size={13} onAccent />
        Export Excel (.xlsx)
      </button>
    </div>
  )

  return (
    <div className={styles.root} data-empty={!opened ? 'true' : undefined}>
      {toolbarTarget ? createPortal(headerBar, toolbarTarget) : null}
      <input
        ref={fileInput}
        type="file"
        accept=".xlsx,.csv,.tsv"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void openSpreadsheet(f)
          e.target.value = ''
        }}
      />

      {error && <p role="alert" className={styles.error}>{error}</p>}

      {!opened ? (
        <JellyDropStage
          tone="data"
          icon="table"
          title="Edit Excel spreadsheets & tables locally"
          subtitle="Open any .xlsx, CSV, or TSV workbook, or start a blank sheet with live formulas (SUM, AVERAGE, IF), multi-sheet tabs, sorting, and instant Excel or PDF export."
          buttonLabel="Choose spreadsheet"
          onPick={() => fileInput.current?.click()}
          onDropFiles={(dropped) => {
            if (dropped[0]) void openSpreadsheet(dropped[0])
          }}
          belowActions={
            <>
              <button
                type="button"
                className={jellyStageStyles.subtleBtn}
                onClick={() => openTemplate('blank')}
              >
                Create blank sheet
              </button>
              <button
                type="button"
                className={jellyStageStyles.subtleBtn}
                onClick={() => openTemplate('budget')}
              >
                Try Budget template
              </button>
            </>
          }
          belowNote="Drop .xlsx, .csv, or .tsv files here · No upload · Live formula engine runs in your browser"
        />
      ) : (
        <>
      {/* Primary Liquid Glass Ribbon Toolbar */}
      <div className={`${styles.surface} ${styles.toolbar}`}>
        <div className={styles.toolbarGroup}>
          <input
            className={styles.input}
            value={workbook.title}
            aria-label="Workbook file name"
            style={{ width: '10.5rem', fontWeight: 700 }}
            onChange={(e) => setWorkbook((wb) => ({ ...wb, title: e.target.value }))}
          />
          <select
            className={styles.select}
            aria-label="Load template"
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) openTemplate(e.target.value)
              e.target.value = ''
            }}
          >
            <option value="" disabled>Templates…</option>
            <option value="budget">Monthly Budget (with formulas)</option>
            <option value="invoice">Invoice &amp; Tax Table</option>
            <option value="blank">Blank Spreadsheet</option>
          </select>
        </div>

        <span className={styles.divider} />

        <div className={styles.toolbarGroup}>
          <button
            type="button"
            className={`${styles.btn} ${styles.iconBtn}`}
            data-active={!!selectedStyle.bold}
            title="Bold cell"
            aria-label="Bold cell"
            onClick={() => toggleStyle({ bold: !selectedStyle.bold })}
          >
            <FacetedGlyph kind="bold" size={13} />
          </button>
          <button
            type="button"
            className={`${styles.btn} ${styles.iconBtn}`}
            data-active={!!selectedStyle.currency}
            title="Format as currency ($)"
            aria-label="Format as currency"
            onClick={() => toggleStyle({ currency: !selectedStyle.currency, align: 'right' })}
          >
            <FacetedGlyph kind="currency" size={13} />
          </button>
          <button type="button" className={styles.btn} onClick={() => insertQuickFormula('SUM')} title="Insert SUM formula">
            <FacetedGlyph kind="sigma" size={12} />
            SUM
          </button>
          <button type="button" className={styles.btn} onClick={() => insertQuickFormula('AVERAGE')} title="Insert AVERAGE formula">
            <FacetedGlyph kind="bar-chart" size={12} />
            AVG
          </button>
        </div>

        <span className={styles.divider} />

        <div className={styles.toolbarGroup}>
          <button type="button" className={styles.btn} onClick={addRow}>
            <FacetedGlyph kind="plus" size={11} />
            Row
          </button>
          <button type="button" className={styles.btn} onClick={addColumn}>
            <FacetedGlyph kind="plus" size={11} />
            Col
          </button>
          <button type="button" className={styles.btn} onClick={deleteSelectedRow} title="Delete selected row">
            <FacetedGlyph kind="minus" size={11} />
            Row
          </button>
          <button type="button" className={styles.btn} onClick={deleteSelectedCol} title="Delete selected column">
            <FacetedGlyph kind="minus" size={11} />
            Col
          </button>
          <button type="button" className={styles.btn} onClick={() => sortBySelectedColumn('asc')} title="Sort selected column A to Z">
            <FacetedGlyph kind="sort" size={12} />
            A→Z
          </button>
          <button type="button" className={styles.btn} onClick={() => sortBySelectedColumn('desc')} title="Sort selected column Z to A">
            <FacetedGlyph kind="sort" size={12} />
            Z→A
          </button>
        </div>

        <span className={styles.spacer} />

        <div className={styles.toolbarGroup}>
          <input
            type="search"
            className={styles.input}
            placeholder="Find in sheet…"
            value={search}
            style={{ width: '9rem' }}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button type="button" className={styles.btn} onClick={exportCsv}>
            <FacetedGlyph kind="file" size={12} />
            CSV
          </button>
          <button type="button" className={styles.btn} onClick={printPdf}>
            <FacetedGlyph kind="file" size={12} />
            PDF
          </button>
          <button type="button" className={styles.btnAccent} onClick={exportXlsx}>
            <FacetedGlyph kind="download" size={12} onAccent />
            Excel (.xlsx)
          </button>
        </div>
      </div>

      {/* Formula Bar */}
      <div className={`${styles.surface} ${styles.formulaBar}`}>
        <span className={styles.cellBadge}>{selectedRef}</span>
        <span className="text-xs font-bold italic text-muted-foreground">fx</span>
        <input
          className={styles.formulaInput}
          value={selectedRaw}
          aria-label="Formula or cell value"
          placeholder="Type a value or formula like =SUM(B2:B6) or =B2*C2"
          onChange={(e) => updateCell(selected.r, selected.c, e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              setSelected((s) => ({ r: Math.min(sheet.rows.length - 1, s.r + 1), c: s.c }))
            }
          }}
        />
        <span className="hidden text-[11px] text-muted-foreground sm:inline">
          Supports SUM, AVERAGE, MIN, MAX, COUNT, ROUND, IF
        </span>
      </div>

      {/* Spreadsheet Grid */}
      <div className={styles.gridWrap}>
        <table className={styles.sheetTable}>
          <thead>
            <tr>
              <th className={styles.cornerCell}>#</th>
              {(sheet.rows[0] ?? []).map((_, c) => (
                <th
                  key={c}
                  style={selected.c === c ? { color: '#ff6b00', background: '#ff6b0014' } : undefined}
                >
                  {colIndexToLetter(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((row, r) => (
              <tr key={r}>
                <th
                  className={styles.rowHeader}
                  style={selected.r === r ? { color: '#ff6b00', background: '#ff6b0014' } : undefined}
                >
                  {r + 1}
                </th>
                {row.map((rawVal, c) => {
                  const ref = cellRef(r, c)
                  const isSel = selected.r === r && selected.c === c
                  const st = sheet.styles?.[ref]
                  const display = formatDisplayValue(evaluated[r]?.[c] ?? '', st)
                  const matches = search.trim() && display.toLowerCase().includes(search.trim().toLowerCase())
                  return (
                    <td
                      key={c}
                      data-selected={isSel}
                      style={{
                        fontWeight: st?.bold || r === 0 ? 700 : undefined,
                        textAlign: st?.align,
                        background: matches ? '#ff6b0024' : undefined,
                      }}
                      onClick={() => {
                        setSelected({ r, c })
                        setEditing(false)
                      }}
                      onDoubleClick={() => {
                        setSelected({ r, c })
                        setEditing(true)
                      }}
                    >
                      {isSel && editing ? (
                        <input
                          autoFocus
                          className={styles.cellEditor}
                          value={rawVal}
                          onChange={(e) => updateCell(r, c, e.target.value)}
                          onBlur={() => setEditing(false)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              setEditing(false)
                              setSelected({ r: Math.min(sheet.rows.length - 1, r + 1), c })
                            } else if (e.key === 'Tab') {
                              e.preventDefault()
                              setEditing(false)
                              setSelected({ r, c: Math.min(row.length - 1, c + 1) })
                            } else if (e.key === 'Escape') {
                              setEditing(false)
                            }
                          }}
                        />
                      ) : (
                        <span
                          className={styles.cellDisplay}
                          tabIndex={isSel ? 0 : -1}
                          onKeyDown={(e) => {
                            if (e.key === 'ArrowDown') { e.preventDefault(); setSelected({ r: Math.min(sheet.rows.length - 1, r + 1), c }) }
                            else if (e.key === 'ArrowUp') { e.preventDefault(); setSelected({ r: Math.max(0, r - 1), c }) }
                            else if (e.key === 'ArrowRight' || e.key === 'Tab') { e.preventDefault(); setSelected({ r, c: Math.min(row.length - 1, c + 1) }) }
                            else if (e.key === 'ArrowLeft') { e.preventDefault(); setSelected({ r, c: Math.max(0, c - 1) }) }
                            else if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); setEditing(true) }
                            else if (e.key === 'Backspace' || e.key === 'Delete') { updateCell(r, c, '') }
                            else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) {
                              updateCell(r, c, e.key)
                              setEditing(true)
                            }
                          }}
                        >
                          {display}
                        </span>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Bottom Sheet Tabs */}
      <div className={`${styles.surface} ${styles.sheetTabs}`}>
        {workbook.sheets.map((s, idx) => (
          <button
            key={idx}
            type="button"
            className={styles.btn}
            data-active={idx === sheetIdx}
            onClick={() => {
              setSheetIdx(idx)
              setSelected({ r: 0, c: 0 })
              setEditing(false)
            }}
          >
            {s.name}
          </button>
        ))}
        <button type="button" className={styles.btn} onClick={addSheet}>
          <FacetedGlyph kind="plus" size={11} />
          Add sheet
        </button>
        <span className={styles.spacer} />
        <span className="text-[11px] text-muted-foreground">
          {sheet.rows.length} rows × {sheet.rows[0]?.length ?? 0} cols · Double-click any cell to edit
        </span>
      </div>
        </>
      )}
    </div>
  )
}
