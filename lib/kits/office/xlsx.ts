import { strFromU8, strToU8, zipSync } from 'fflate'
import { XMLParser } from 'fast-xml-parser'
import Papa from 'papaparse'
import { escapeHtml } from '../common'
import { readOfficeArchive } from '../file-tools/core'

export type CellStyle = {
  bold?: boolean
  italic?: boolean
  align?: 'left' | 'center' | 'right'
  currency?: boolean
  bg?: string
}

export type SheetData = {
  name: string
  rows: string[][]
  styles?: Record<string, CellStyle>
}

export type WorkbookData = {
  title: string
  sheets: SheetData[]
}

const xmlEscape = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

export function colIndexToLetter(index: number): string {
  let n = index + 1
  let out = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    out = String.fromCharCode(65 + rem) + out
    n = Math.floor((n - 1) / 26)
  }
  return out
}

export function letterToColIndex(letters: string): number {
  let out = 0
  const upper = letters.toUpperCase()
  for (let i = 0; i < upper.length; i++) {
    out = out * 26 + (upper.charCodeAt(i) - 64)
  }
  return out - 1
}

export function cellRef(row: number, col: number): string {
  return `${colIndexToLetter(col)}${row + 1}`
}

export function parseCellRef(ref: string): { row: number; col: number } | null {
  const m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(ref.trim())
  if (!m) return null
  return { col: letterToColIndex(m[1]!), row: Number(m[2]) - 1 }
}

function asArray<T>(val: T | T[] | undefined): T[] {
  if (val === undefined || val === null) return []
  return Array.isArray(val) ? val : [val]
}

function extractSharedString(si: unknown): string {
  if (typeof si === 'string' || typeof si === 'number') return String(si)
  if (!si || typeof si !== 'object') return ''
  const rec = si as Record<string, unknown>
  if (typeof rec.t === 'string' || typeof rec.t === 'number') return String(rec.t)
  if (rec.t && typeof rec.t === 'object' && '#text' in (rec.t as Record<string, unknown>)) {
    return String((rec.t as Record<string, unknown>)['#text'] ?? '')
  }
  if (rec.r) {
    return asArray(rec.r)
      .map((run) => {
        if (!run || typeof run !== 'object') return ''
        const t = (run as Record<string, unknown>).t
        if (typeof t === 'string' || typeof t === 'number') return String(t)
        if (t && typeof t === 'object' && '#text' in (t as Record<string, unknown>)) {
          return String((t as Record<string, unknown>)['#text'] ?? '')
        }
        return ''
      })
      .join('')
  }
  return ''
}

export async function readWorkbook(file: File): Promise<WorkbookData> {
  const title = file.name.replace(/\.(xlsx|xlsm|csv|tsv)$/i, '') || 'Workbook'
  if (/\.(csv|tsv|txt)$/i.test(file.name) || file.type.startsWith('text/')) {
    const raw = await file.text()
    const parsed = Papa.parse<string[]>(raw, { skipEmptyLines: false })
    const rows = (parsed.data || []).map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '')) : []))
    while (rows.length > 1 && rows[rows.length - 1]!.every((c) => c === '')) rows.pop()
    return {
      title,
      sheets: [{ name: 'Sheet1', rows: rows.length ? normalizeGrid(rows) : makeEmptyGrid(20, 8) }],
    }
  }

  if (file.size > 24 * 1024 * 1024) throw new Error('Choose a spreadsheet smaller than 24 MB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const parts = await readOfficeArchive(bytes, 64 * 1024 * 1024)
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    trimValues: false,
    parseTagValue: false,
  })

  // Shared strings
  const sharedStrings: string[] = []
  const ssPart = parts['xl/sharedStrings.xml']
  if (ssPart) {
    const ssXml = parser.parse(strFromU8(ssPart)) as { sst?: { si?: unknown } }
    for (const si of asArray(ssXml?.sst?.si)) {
      sharedStrings.push(extractSharedString(si))
    }
  }

  // Workbook sheets + rels
  const wbPart = parts['xl/workbook.xml']
  if (!wbPart) throw new Error('This file does not appear to be a valid .xlsx workbook.')
  const wbXml = parser.parse(strFromU8(wbPart)) as {
    workbook?: { sheets?: { sheet?: unknown } }
  }
  const relsPart = parts['xl/_rels/workbook.xml.rels']
  const relMap = new Map<string, string>()
  if (relsPart) {
    const relsXml = parser.parse(strFromU8(relsPart)) as {
      Relationships?: { Relationship?: unknown }
    }
    for (const rel of asArray(relsXml?.Relationships?.Relationship)) {
      if (rel && typeof rel === 'object') {
        const r = rel as Record<string, string>
        if (r['@_Id'] && r['@_Target']) relMap.set(r['@_Id'], r['@_Target'])
      }
    }
  }

  const sheetNodes = asArray(wbXml?.workbook?.sheets?.sheet)
  const sheets: SheetData[] = []
  for (let idx = 0; idx < sheetNodes.length; idx++) {
    const node = sheetNodes[idx] as Record<string, string>
    const name = node?.['@_name'] || `Sheet${idx + 1}`
    const rId = node?.['@_r:id'] || node?.['@_id']
    let target = rId ? relMap.get(rId) : undefined
    if (!target) target = `worksheets/sheet${idx + 1}.xml`
    target = target.replace(/^\/+/, '')
    if (!target.startsWith('xl/')) target = `xl/${target}`
    const sheetBytes = parts[target]
    if (!sheetBytes) continue
    const sheetXml = parser.parse(strFromU8(sheetBytes)) as {
      worksheet?: { sheetData?: { row?: unknown } }
    }
    const grid: string[][] = []
    let maxCol = 0
    for (const rowNode of asArray(sheetXml?.worksheet?.sheetData?.row)) {
      if (!rowNode || typeof rowNode !== 'object') continue
      const rn = rowNode as Record<string, unknown>
      const rowNum = Number(rn['@_r']) || grid.length + 1
      const rowIdx = Math.max(0, rowNum - 1)
      while (grid.length <= rowIdx) grid.push([])
      const rowArr = grid[rowIdx]!
      let fallbackCol = 0
      for (const cellNode of asArray(rn.c)) {
        if (!cellNode || typeof cellNode !== 'object') continue
        const cn = cellNode as Record<string, unknown>
        const refStr = typeof cn['@_r'] === 'string' ? cn['@_r'] : ''
        const parsedRef = refStr ? parseCellRef(refStr) : null
        const colIdx = parsedRef ? parsedRef.col : fallbackCol
        fallbackCol = colIdx + 1
        if (colIdx > maxCol) maxCol = colIdx
        while (rowArr.length <= colIdx) rowArr.push('')

        const type = String(cn['@_t'] ?? '')
        const formulaNode = cn.f
        const rawFormula =
          typeof formulaNode === 'string'
            ? formulaNode
            : formulaNode && typeof formulaNode === 'object' && '#text' in (formulaNode as Record<string, unknown>)
              ? String((formulaNode as Record<string, unknown>)['#text'] ?? '')
              : ''
        if (rawFormula) {
          rowArr[colIdx] = rawFormula.startsWith('=') ? rawFormula : `=${rawFormula}`
          continue
        }
        const vRaw = cn.v
        const vStr =
          typeof vRaw === 'string' || typeof vRaw === 'number'
            ? String(vRaw)
            : vRaw && typeof vRaw === 'object' && '#text' in (vRaw as Record<string, unknown>)
              ? String((vRaw as Record<string, unknown>)['#text'] ?? '')
              : ''
        if (type === 's') {
          const si = Number(vStr)
          rowArr[colIdx] = Number.isInteger(si) && si >= 0 && si < sharedStrings.length ? sharedStrings[si]! : vStr
        } else if (type === 'inlineStr' && cn.is) {
          rowArr[colIdx] = extractSharedString(cn.is)
        } else if (type === 'b') {
          rowArr[colIdx] = vStr === '1' ? 'TRUE' : 'FALSE'
        } else {
          rowArr[colIdx] = vStr
        }
      }
    }
    const cols = Math.max(maxCol + 1, 1)
    const normalized = grid.map((r) => {
      const next = r.slice()
      while (next.length < cols) next.push('')
      return next
    })
    sheets.push({ name, rows: normalized.length ? normalized : makeEmptyGrid(16, 8) })
  }

  if (!sheets.length) throw new Error('No readable worksheets were found in this .xlsx file.')
  return { title, sheets }
}

export function makeEmptyGrid(rows: number, cols: number): string[][] {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => ''))
}

export function normalizeGrid(rows: string[][], minRows = 1, minCols = 1): string[][] {
  const colCount = Math.max(minCols, ...rows.map((r) => r.length))
  const rowCount = Math.max(minRows, rows.length)
  return Array.from({ length: rowCount }, (_, r) => {
    const src = rows[r] || []
    return Array.from({ length: colCount }, (_, c) => src[c] ?? '')
  })
}

/* -------------------------------------------------------------------------- */
/* Safe Formula Evaluator (No eval / Function — recursive descent parser)     */
/* -------------------------------------------------------------------------- */

function toNumber(raw: string): number {
  const cleaned = raw.replace(/[$,€£%\s,]/g, '')
  if (!cleaned) return 0
  const n = Number(cleaned)
  return Number.isFinite(n) ? n : NaN
}

function parseArithmetic(expr: string): number {
  let pos = 0
  const skip = () => {
    while (pos < expr.length && /\s/.test(expr[pos]!)) pos++
  }
  const parseExpr = (): number => {
    let left = parseTerm()
    while (true) {
      skip()
      if (expr[pos] === '+') {
        pos++
        left += parseTerm()
      } else if (expr[pos] === '-') {
        pos++
        left -= parseTerm()
      } else break
    }
    return left
  }
  const parseTerm = (): number => {
    let left = parsePower()
    while (true) {
      skip()
      if (expr[pos] === '*') {
        pos++
        left *= parsePower()
      } else if (expr[pos] === '/') {
        pos++
        const right = parsePower()
        left = right === 0 ? NaN : left / right
      } else break
    }
    return left
  }
  const parsePower = (): number => {
    let base = parseUnary()
    skip()
    if (expr[pos] === '^') {
      pos++
      base = Math.pow(base, parsePower())
    }
    return base
  }
  const parseUnary = (): number => {
    skip()
    if (expr[pos] === '+') {
      pos++
      return parseUnary()
    }
    if (expr[pos] === '-') {
      pos++
      return -parseUnary()
    }
    return parseAtom()
  }
  const parseAtom = (): number => {
    skip()
    if (expr[pos] === '(') {
      pos++
      const val = parseExpr()
      skip()
      if (expr[pos] === ')') pos++
      return val
    }
    const start = pos
    while (pos < expr.length && /[\d.]/.test(expr[pos]!)) pos++
    if (pos === start) return NaN
    return Number(expr.slice(start, pos))
  }
  const result = parseExpr()
  skip()
  return pos === expr.length ? result : NaN
}

function splitFormulaArgs(argStr: string): string[] {
  const args: string[] = []
  let depth = 0
  let inQuotes = false
  let cur = ''
  for (let i = 0; i < argStr.length; i++) {
    const ch = argStr[i]!
    if (ch === '"') {
      inQuotes = !inQuotes
      cur += ch
    } else if (!inQuotes && ch === '(') {
      depth++
      cur += ch
    } else if (!inQuotes && ch === ')') {
      depth--
      cur += ch
    } else if (!inQuotes && depth === 0 && ch === ',') {
      args.push(cur.trim())
      cur = ''
    } else {
      cur += ch
    }
  }
  if (cur.trim() || args.length) args.push(cur.trim())
  return args
}

export function evaluateSheet(sheet: SheetData): string[][] {
  const rows = sheet.rows
  const cache = new Map<string, string>()
  const visiting = new Set<string>()

  const getCellValue = (r: number, c: number): string => {
    const key = `${r}:${c}`
    if (cache.has(key)) return cache.get(key)!
    const raw = (rows[r]?.[c] ?? '').trim()
    if (!raw.startsWith('=')) {
      cache.set(key, rows[r]?.[c] ?? '')
      return rows[r]?.[c] ?? ''
    }
    if (visiting.has(key)) return '#CYCLE!'
    visiting.add(key)
    const computed = evalFormula(raw.slice(1).trim())
    visiting.delete(key)
    cache.set(key, computed)
    return computed
  }

  const expandRangeValues = (token: string): string[] => {
    const rangeMatch = /^\$?([A-Za-z]{1,3})\$?(\d+):\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(token.trim())
    if (rangeMatch) {
      const c1 = letterToColIndex(rangeMatch[1]!)
      const r1 = Number(rangeMatch[2]) - 1
      const c2 = letterToColIndex(rangeMatch[3]!)
      const r2 = Number(rangeMatch[4]) - 1
      const out: string[] = []
      const rMin = Math.min(r1, r2), rMax = Math.max(r1, r2)
      const cMin = Math.min(c1, c2), cMax = Math.max(c1, c2)
      for (let r = rMin; r <= rMax && out.length < 5000; r++) {
        for (let c = cMin; c <= cMax && out.length < 5000; c++) {
          out.push(getCellValue(r, c))
        }
      }
      return out
    }
    const single = parseCellRef(token)
    if (single) return [getCellValue(single.row, single.col)]
    const trimmed = token.trim()
    if (trimmed.startsWith('"') && trimmed.endsWith('"')) return [trimmed.slice(1, -1)]
    return [evalFormula(trimmed)]
  }

  const evalCondition = (cond: string): boolean => {
    const m = /^(.+?)(<=|>=|<>|!=|=|<|>)(.+)$/.exec(cond)
    if (!m) return Boolean(toNumber(evalFormula(cond)))
    const leftRaw = evalFormula(m[1]!.trim())
    const rightRaw = evalFormula(m[3]!.trim())
    const lNum = toNumber(leftRaw)
    const rNum = toNumber(rightRaw)
    const numeric = !Number.isNaN(lNum) && !Number.isNaN(rNum)
    const op = m[2]!
    if (op === '=' || op === '==') return numeric ? lNum === rNum : leftRaw === rightRaw
    if (op === '!=' || op === '<>') return numeric ? lNum !== rNum : leftRaw !== rightRaw
    if (op === '<') return numeric ? lNum < rNum : leftRaw < rightRaw
    if (op === '>') return numeric ? lNum > rNum : leftRaw > rightRaw
    if (op === '<=') return numeric ? lNum <= rNum : leftRaw <= rightRaw
    if (op === '>=') return numeric ? lNum >= rNum : leftRaw >= rightRaw
    return false
  }

  const formatNum = (n: number) => {
    if (!Number.isFinite(n)) return '#ERR!'
    return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(4)))
  }

  const evalFormula = (expr: string): string => {
    if (!expr) return ''
    if (expr.startsWith('"') && expr.endsWith('"')) return expr.slice(1, -1)

    // Function call e.g. SUM(A1:A5), IF(A1>10,"Yes","No")
    const fnMatch = /^([A-Za-z]+)\((.*)\)$/.exec(expr)
    if (fnMatch) {
      const fn = fnMatch[1]!.toUpperCase()
      const args = splitFormulaArgs(fnMatch[2]!)
      if (fn === 'IF' && args.length >= 2) {
        const ok = evalCondition(args[0]!)
        const chosen = ok ? args[1]! : (args[2] ?? '')
        return evalFormula(chosen)
      }
      if (fn === 'CONCAT' || fn === 'CONCATENATE') {
        return args.flatMap(expandRangeValues).join('')
      }
      if (fn === 'ROUND' && args.length >= 1) {
        const val = toNumber(evalFormula(args[0]!))
        const digits = args[1] ? Math.max(0, Math.min(8, Math.round(toNumber(evalFormula(args[1]!))))) : 0
        if (Number.isNaN(val)) return '#ERR!'
        const factor = Math.pow(10, digits)
        return String(Math.round(val * factor) / factor)
      }
      if (fn === 'ABS' && args.length >= 1) {
        const val = toNumber(evalFormula(args[0]!))
        return Number.isNaN(val) ? '#ERR!' : formatNum(Math.abs(val))
      }
      const values = args.flatMap(expandRangeValues)
      if (fn === 'COUNTA') return String(values.filter((v) => v.trim() !== '').length)
      const nums = values
        .map((v) => (v.trim() === '' ? NaN : toNumber(v)))
        .filter((n) => !Number.isNaN(n))
      if (fn === 'COUNT') return String(nums.length)
      if (fn === 'SUM') return formatNum(nums.reduce((a, b) => a + b, 0))
      if (fn === 'AVERAGE' || fn === 'AVG') {
        return nums.length ? formatNum(nums.reduce((a, b) => a + b, 0) / nums.length) : '0'
      }
      if (fn === 'MIN') return nums.length ? formatNum(Math.min(...nums)) : '0'
      if (fn === 'MAX') return nums.length ? formatNum(Math.max(...nums)) : '0'
    }

    // Replace inline cell references with numeric values and evaluate arithmetic
    let resolved = expr
    // Resolve nested functions first if simple
    resolved = resolved.replace(/([A-Za-z]+)\(([^()]*)\)/g, (whole) => {
      const r = evalFormula(whole)
      const n = toNumber(r)
      return Number.isNaN(n) ? '0' : String(n)
    })
    resolved = resolved.replace(/\$?[A-Za-z]{1,3}\$?\d+/g, (tok) => {
      const ref = parseCellRef(tok)
      if (!ref) return tok
      const val = getCellValue(ref.row, ref.col)
      const n = toNumber(val)
      return Number.isNaN(n) ? '0' : String(n)
    })

    const numRes = parseArithmetic(resolved)
    if (!Number.isNaN(numRes)) return formatNum(numRes)
    const directRef = parseCellRef(expr)
    if (directRef) return getCellValue(directRef.row, directRef.col)
    return '#ERR!'
  }

  return rows.map((row, r) => row.map((_, c) => getCellValue(r, c)))
}

/* -------------------------------------------------------------------------- */
/* Real Standards-Compliant .xlsx Writer (via fflate)                         */
/* -------------------------------------------------------------------------- */

export function writeXlsx(workbook: WorkbookData): Uint8Array {
  const sheets = workbook.sheets.length ? workbook.sheets : [{ name: 'Sheet1', rows: [['']] }]
  const files: Record<string, Uint8Array> = {}

  const contentTypesOverrides = sheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join('')

  files['[Content_Types].xml'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
      contentTypesOverrides +
      `</Types>`,
  )

  files['_rels/.rels'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
      `</Relationships>`,
  )

  const sheetDefs = sheets
    .map(
      (s, i) =>
        `<sheet name="${xmlEscape(s.name.slice(0, 31) || `Sheet${i + 1}`)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
    )
    .join('')

  files['xl/workbook.xml'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<sheets>${sheetDefs}</sheets></workbook>`,
  )

  const wbRels =
    sheets
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
      )
      .join('') +
    `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`

  files['xl/_rels/workbook.xml.rels'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${wbRels}</Relationships>`,
  )

  // Style 0 = normal, Style 1 = bold header
  files['xl/styles.xml'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      `<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>` +
      `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
      `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
      `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
      `<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>` +
      `</styleSheet>`,
  )

  sheets.forEach((sheet, idx) => {
    const evaluated = evaluateSheet(sheet)
    const rowXml: string[] = []
    for (let r = 0; r < sheet.rows.length; r++) {
      const row = sheet.rows[r]!
      const cellsXml: string[] = []
      for (let c = 0; c < row.length; c++) {
        const raw = row[c] ?? ''
        if (raw === '') continue
        const ref = cellRef(r, c)
        const isBold = sheet.styles?.[ref]?.bold || r === 0
        const sAttr = isBold ? ' s="1"' : ''
        if (raw.startsWith('=')) {
          const val = evaluated[r]?.[c] ?? ''
          const numVal = Number(val)
          const vTag = val !== '' && Number.isFinite(numVal) ? `<v>${numVal}</v>` : ''
          cellsXml.push(`<c r="${ref}"${sAttr}><f>${xmlEscape(raw.slice(1))}</f>${vTag}</c>`)
        } else if (/^-?\d+(\.\d+)?$/.test(raw.trim())) {
          cellsXml.push(`<c r="${ref}"${sAttr}><v>${raw.trim()}</v></c>`)
        } else {
          cellsXml.push(`<c r="${ref}" t="inlineStr"${sAttr}><is><t>${xmlEscape(raw)}</t></is></c>`)
        }
      }
      if (cellsXml.length) rowXml.push(`<row r="${r + 1}">${cellsXml.join('')}</row>`)
    }
    files[`xl/worksheets/sheet${idx + 1}.xml`] = strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
        `<sheetData>${rowXml.join('')}</sheetData></worksheet>`,
    )
  })

  return zipSync(files, { level: 6 })
}

export function sheetToCsv(sheet: SheetData): string {
  const evaluated = evaluateSheet(sheet)
  // Trim trailing completely empty rows
  const trimmed = evaluated.slice()
  while (trimmed.length > 1 && trimmed[trimmed.length - 1]!.every((v) => v === '')) trimmed.pop()
  return Papa.unparse(trimmed)
}

export function workbookToHtml(workbook: WorkbookData): string {
  const sections = workbook.sheets.map((sheet, index) => {
    const evaluated = evaluateSheet(sheet)
    const nonEmptyRows = evaluated.filter((r) => r.some((cell) => cell.trim() !== ''))
    if (!nonEmptyRows.length) return ''
    const maxCols = Math.max(1, ...nonEmptyRows.map((r) => {
      let last = 0
      for (let i = 0; i < r.length; i++) if (r[i]!.trim() !== '') last = i + 1
      return last
    }))
    const [head, ...body] = nonEmptyRows
    const headHtml = head
      ? `<thead><tr>${head.slice(0, maxCols).map((cell) => `<th>${escapeHtml(cell)}</th>`).join('')}</tr></thead>`
      : ''
    const bodyHtml = body.length
      ? `<tbody>${body
          .map(
            (r) =>
              `<tr>${r
                .slice(0, maxCols)
                .map((cell) => `<td>${escapeHtml(cell)}</td>`)
                .join('')}</tr>`,
          )
          .join('')}</tbody>`
      : ''
    const breakEl = index > 0 ? '<hr class="page-break">' : ''
    return `${breakEl}<h2>${escapeHtml(sheet.name)}</h2><table>${headHtml}${bodyHtml}</table>`
  })
  return `<!doctype html><html><head><title>${escapeHtml(workbook.title)}</title><style>h2{font-size:14pt;margin:12px 0 8px}table{width:100%;border-collapse:collapse;font-size:10pt}th{background:#f5f5f7;font-weight:700;text-align:left}th,td{border:1px solid #d4d4d8;padding:6px 8px;vertical-align:top}</style></head><body>${sections.join('\n')}</body></html>`
}
