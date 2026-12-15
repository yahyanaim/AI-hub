import type { PDFDocumentProxy } from 'pdfjs-dist'
import { PDFDocument, PDFName, PDFRawStream, PDFArray, PDFRef } from 'pdf-lib'
import { inflateSync, deflateSync } from 'fflate'
import { openRenderedPDF, pageIndices } from '../engines/pdf'
import { canvas, canvasBlob, ctx } from '../engines/image'
import { sheetToCsv, writeXlsx, type SheetData } from '../office/xlsx'

type PositionedItem = {
  str: string
  x: number
  y: number
  width: number
  height: number
}

async function getPageItems(pdf: PDFDocumentProxy, pageNum: number): Promise<PositionedItem[]> {
  const page = await pdf.getPage(pageNum)
  const content = await page.getTextContent()
  const out: PositionedItem[] = []
  for (const raw of content.items) {
    if (!('str' in raw)) continue
    const text = raw.str
    if (!text || !text.trim()) continue
    const t = raw.transform
    const height = Math.max(Math.abs(t[3] ?? 0), Math.abs(t[0] ?? 0), raw.height || 10)
    out.push({
      str: text,
      x: t[4] ?? 0,
      y: t[5] ?? 0,
      width: raw.width || text.length * height * 0.5,
      height,
    })
  }
  return out
}

function groupIntoLines(items: PositionedItem[]): { y: number; avgHeight: number; items: PositionedItem[] }[] {
  const sorted = items.slice().sort((a, b) => b.y - a.y || a.x - b.x)
  const lines: { y: number; items: PositionedItem[] }[] = []
  for (const item of sorted) {
    const tol = Math.max(3, item.height * 0.45)
    const found = lines.find((line) => Math.abs(line.y - item.y) <= tol)
    if (found) found.items.push(item)
    else lines.push({ y: item.y, items: [item] })
  }
  return lines.map((line) => {
    line.items.sort((a, b) => a.x - b.x)
    const avgHeight = line.items.reduce((acc, it) => acc + it.height, 0) / line.items.length
    return { y: line.y, avgHeight, items: line.items }
  })
}

export async function pdfToMarkdown(
  file: File,
  options: { password?: string; pages?: string; pageBreaks?: boolean } = {},
  renderPDF: typeof openRenderedPDF = openRenderedPDF,
): Promise<{ markdown: string; pages: number }> {
  const pdf = await renderPDF(file, options.password || '')
  try {
    const indices = pageIndices(options.pages || '', pdf.numPages)
    const allHeights: number[] = []
    const pageLinesList: { pageNum: number; lines: ReturnType<typeof groupIntoLines> }[] = []
    for (const idx of indices) {
      const items = await getPageItems(pdf, idx + 1)
      const lines = groupIntoLines(items)
      lines.forEach((l) => allHeights.push(l.avgHeight))
      pageLinesList.push({ pageNum: idx + 1, lines })
    }
    allHeights.sort((a, b) => a - b)
    const bodyHeight = allHeights.length ? allHeights[Math.floor(allHeights.length * 0.5)]! : 11

    const sections: string[] = []
    for (const { lines } of pageLinesList) {
      const mdBlocks: string[] = []
      let paragraph = ''
      let prevY = Infinity
      const flush = () => {
        if (paragraph.trim()) mdBlocks.push(paragraph.trim())
        paragraph = ''
      }
      for (const line of lines) {
        let text = ''
        for (let i = 0; i < line.items.length; i++) {
          const cur = line.items[i]!
          if (i > 0) {
            const prev = line.items[i - 1]!
            const gap = cur.x - (prev.x + prev.width)
            if (gap > Math.max(1.5, cur.height * 0.18)) text += ' '
          }
          text += cur.str
        }
        text = text.replace(/\s+/g, ' ').trim()
        if (!text) continue

        const ratio = line.avgHeight / Math.max(1, bodyHeight)
        const yGap = prevY - line.y
        prevY = line.y

        if (ratio >= 1.55 && text.length < 140) {
          flush()
          mdBlocks.push(`# ${text}`)
        } else if (ratio >= 1.28 && text.length < 140) {
          flush()
          mdBlocks.push(`## ${text}`)
        } else if (ratio >= 1.13 && text.length < 110 && !/[.?!]$/.test(text)) {
          flush()
          mdBlocks.push(`### ${text}`)
        } else if (/^[•▪◦‣\-*]\s+/.test(text)) {
          flush()
          mdBlocks.push(`- ${text.replace(/^[•▪◦‣\-*]\s+/, '')}`)
        } else if (/^\d+[.)]\s+/.test(text)) {
          flush()
          mdBlocks.push(text.replace(/^(\d+)[)]\s+/, '$1. '))
        } else {
          if (paragraph && yGap > line.avgHeight * 1.85) flush()
          paragraph = paragraph ? `${paragraph} ${text}` : text
        }
      }
      flush()
      sections.push(mdBlocks.join('\n\n'))
    }
    const sep = options.pageBreaks === false ? '\n\n' : '\n\n---\n\n'
    return {
      markdown: sections.filter(Boolean).join(sep) || 'No extractable text was found in this PDF. Try OCR Studio for scanned pages.',
      pages: indices.length,
    }
  } finally {
    await pdf.destroy()
  }
}

export async function pdfToExcel(
  file: File,
  options: { password?: string; pages?: string } = {},
  renderPDF: typeof openRenderedPDF = openRenderedPDF,
): Promise<{ xlsx: Uint8Array; csv: string; preview: string; totalRows: number; sheetsCount: number }> {
  const pdf = await renderPDF(file, options.password || '')
  try {
    const indices = pageIndices(options.pages || '', pdf.numPages)
    const sheets: SheetData[] = []
    let totalRows = 0

    for (const idx of indices) {
      const items = await getPageItems(pdf, idx + 1)
      const lines = groupIntoLines(items)
      if (!lines.length) continue

      // Split each line into cells whenever horizontal gap exceeds 1.15 * font height
      const splitLines = lines.map((line) => {
        const cells: { x: number; text: string }[] = []
        for (const item of line.items) {
          const prev = cells[cells.length - 1]
          const prevEnd = prev ? prev.x + prev.text.length * line.avgHeight * 0.48 : -Infinity
          const gap = item.x - prevEnd
          if (prev && gap < Math.max(8, line.avgHeight * 0.95)) {
            prev.text = `${prev.text}${gap > 1.5 ? ' ' : ''}${item.str}`.trim()
          } else {
            cells.push({ x: item.x, text: item.str.trim() })
          }
        }
        return cells
      })

      // Cluster X anchors across lines to align columns cleanly
      const allXs = splitLines
        .flatMap((row) => row.map((c) => c.x))
        .sort((a, b) => a - b)
      const anchors: number[] = []
      for (const x of allXs) {
        const last = anchors[anchors.length - 1]
        if (last === undefined || x - last > 24) anchors.push(x)
      }

      const rows: string[][] = splitLines.map((cells) => {
        if (anchors.length <= 1) return [cells.map((c) => c.text).join(' ')]
        const row = Array.from({ length: anchors.length }, () => '')
        for (const cell of cells) {
          let bestIdx = 0
          let bestDist = Infinity
          for (let i = 0; i < anchors.length; i++) {
            const d = Math.abs(cell.x - anchors[i]!)
            if (d < bestDist) {
              bestDist = d
              bestIdx = i
            }
          }
          row[bestIdx] = row[bestIdx] ? `${row[bestIdx]} ${cell.text}` : cell.text
        }
        return row
      })

      // Drop columns that are completely empty
      const colCount = Math.max(1, ...rows.map((r) => r.length))
      const usedCols = Array.from({ length: colCount }, (_, c) => c).filter((c) =>
        rows.some((r) => (r[c] ?? '').trim() !== ''),
      )
      const cleanRows = rows.map((r) => usedCols.map((c) => r[c] ?? ''))
      totalRows += cleanRows.length
      sheets.push({ name: `Page ${idx + 1}`, rows: cleanRows })
    }

    if (!sheets.length) {
      throw new Error('No extractable text tables were found in this PDF. For scanned tables, run OCR Studio first.')
    }

    const title = file.name.replace(/\.pdf$/i, '') || 'tables'
    const xlsx = writeXlsx({ title, sheets })
    const csv = sheets.map((s) => (sheets.length > 1 ? `# ${s.name}\n` : '') + sheetToCsv(s)).join('\n\n')
    const previewLines = sheets
      .slice(0, 3)
      .map(
        (s) =>
          `=== ${s.name} (${s.rows.length} rows) ===\n` +
          s.rows
            .slice(0, 18)
            .map((r) => r.join(' | '))
            .join('\n'),
      )
      .join('\n\n')
    return { xlsx, csv, preview: previewLines, totalRows, sheetsCount: sheets.length }
  } finally {
    await pdf.destroy()
  }
}

function stripWatermarkFromStream(streamText: string, filterText: string): { next: string; removed: number } {
  let removed = 0
  let next = streamText

  // 1. Remove explicit /Artifact << .../Subtype /Watermark ...>> BDC ... EMC blocks
  next = next.replace(/\/Artifact\s*<<[\s\S]*?\/Watermark[\s\S]*?>>\s*BDC[\s\S]*?EMC/g, () => {
    removed++
    return ''
  })

  // 2. Remove BT ... ET blocks containing matching user text (case-insensitive)
  const needle = filterText.trim().toLowerCase()
  if (needle) {
    next = next.replace(/BT[\s\S]*?ET/g, (block) => {
      const literals = Array.from(block.matchAll(/\(([^()]*)\)/g))
        .map((m) => m[1] || '')
        .join('')
        .toLowerCase()
      if (literals.includes(needle)) {
        removed++
        return ''
      }
      return block
    })
  } else {
    // Without explicit text, remove classic diagonal/rotated watermark BT...ET blocks (cm/Tm with rotation)
    next = next.replace(/q[\s\S]{0,160}?\s-?0\.[2-9]\d*\s+0\.[2-9]\d*\s+-?0\.[2-9]\d*\s+0\.[2-9]\d*\s+[\d.-]+\s+[\d.-]+\s+cm[\s\S]{0,600}?BT[\s\S]{0,400}?ET[\s\S]{0,120}?Q/g, () => {
      removed++
      return ''
    })
  }
  return { next, removed }
}

export async function removePdfWatermark(
  file: File,
  options: {
    password?: string
    pages?: string
    mode?: string
    caption?: string
    quality?: number
    scale?: number
  } = {},
  renderPDF: typeof openRenderedPDF = openRenderedPDF,
): Promise<{ pdf: Uint8Array; summary: string }> {
  const mode = options.mode === 'clean-scan' ? 'clean-scan' : 'smart'

  if (mode === 'smart') {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
    const indices = pageIndices(options.pages || '', doc.getPageCount())
    let strippedAnnotations = 0
    let strippedBlocks = 0

    for (const idx of indices) {
      const page = doc.getPage(idx)
      // Remove Watermark / Stamp annotations
      const annots = page.node.Annots()
      if (annots instanceof PDFArray) {
        for (let i = annots.size() - 1; i >= 0; i--) {
          const ref = annots.get(i)
          const dict = doc.context.lookup(ref)
          if (dict && 'get' in dict) {
            const sub = (dict as { get: (k: PDFName) => unknown }).get(PDFName.of('Subtype'))
            const subStr = String(sub ?? '')
            if (subStr.includes('Watermark') || subStr.includes('Stamp')) {
              annots.remove(i)
              strippedAnnotations++
            }
          }
        }
      }

      // Inspect & clean page content streams
      const contents = page.node.get(PDFName.of('Contents'))
      const refs: PDFRef[] = []
      if (contents instanceof PDFRef) refs.push(contents)
      else if (contents instanceof PDFArray) {
        for (let i = 0; i < contents.size(); i++) {
          const item = contents.get(i)
          if (item instanceof PDFRef) refs.push(item)
        }
      }
      for (const ref of refs) {
        const stream = doc.context.lookup(ref)
        if (!(stream instanceof PDFRawStream)) continue
        const filter = String(stream.dict.get(PDFName.of('Filter')) ?? '')
        const isFlate = filter.includes('FlateDecode')
        if (filter && !isFlate) continue
        try {
          const rawBytes = isFlate ? inflateSync(stream.contents) : stream.contents
          const text = new TextDecoder('latin1').decode(rawBytes)
          const { next, removed } = stripWatermarkFromStream(text, options.caption || '')
          if (removed > 0) {
            strippedBlocks += removed
            const encoded = new Uint8Array(next.length)
            for (let k = 0; k < next.length; k++) encoded[k] = next.charCodeAt(k) & 0xff
            const outBytes = isFlate ? deflateSync(encoded) : encoded
            const nextStream = PDFRawStream.of(stream.dict, outBytes)
            nextStream.dict.set(PDFName.of('Length'), doc.context.obj(outBytes.length))
            doc.context.assign(ref, nextStream)
          }
        } catch {
          // Leave unreadable or non-standard stream untouched
        }
      }
    }

    const saved = await doc.save()
    const total = strippedAnnotations + strippedBlocks
    return {
      pdf: saved,
      summary:
        total > 0
          ? `Removed ${strippedAnnotations} watermark annotation(s) and ${strippedBlocks} overlay block(s) while keeping selectable PDF text.`
          : 'No vector/text watermark layers matched. Switch Mode to "clean-scan" to wash out flattened or light-gray watermarks.',
    }
  }

  // Clean-scan mode: rasterize & scrub light gray / faint tinted watermark pixels while keeping crisp dark text
  const pdf = await renderPDF(file, options.password || '')
  try {
    const indices = pageIndices(options.pages || '', pdf.numPages)
    const scale = Math.min(2.5, Math.max(1, options.scale ?? 1.5))
    const cutoff = Math.min(245, Math.max(120, Math.round(255 - ((options.quality ?? 75) / 100) * 110)))
    const outDoc = await PDFDocument.create()

    for (const idx of indices) {
      const p = await pdf.getPage(idx + 1)
      const vp = p.getViewport({ scale })
      const c = canvas(vp.width, vp.height)
      const g = ctx(c)
      await p.render({ canvasContext: g, viewport: vp }).promise
      const img = g.getImageData(0, 0, c.width, c.height)
      const d = img.data
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i]!, gr = d[i + 1]!, b = d[i + 2]!
        const lum = 0.299 * r + 0.587 * gr + 0.114 * b
        const sat = Math.max(r, gr, b) - Math.min(r, gr, b)
        // Wash out faint gray watermarks (high luminance) or faint colored stamps
        if (lum >= cutoff || (lum >= cutoff - 28 && sat > 22 && lum > 135)) {
          d[i] = 255
          d[i + 1] = 255
          d[i + 2] = 255
        }
      }
      g.putImageData(img, 0, 0)
      const blob = await canvasBlob(c, 'image/jpeg', 0.9)
      const jpg = await outDoc.embedJpg(new Uint8Array(await blob.arrayBuffer()))
      const origVp = p.getViewport({ scale: 1 })
      const page = outDoc.addPage([origVp.width, origVp.height])
      page.drawImage(jpg, { x: 0, y: 0, width: origVp.width, height: origVp.height })
    }
    return {
      pdf: await outDoc.save(),
      summary: `Cleaned ${indices.length} page(s) in Clean-Scan mode (threshold ${cutoff}).`,
    }
  } finally {
    await pdf.destroy()
  }
}
