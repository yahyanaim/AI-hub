import { strToU8, zipSync } from 'fflate'
import { readOfficeArchive } from '../file-tools/core'

const xmlEscape = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

export async function readDocxToHtml(file: File): Promise<{ html: string; warnings: string[] }> {
  if (file.size > 16 * 1024 * 1024) throw new Error('Choose a Word (.docx) file smaller than 16 MB.')
  const parts = await readOfficeArchive(new Uint8Array(await file.arrayBuffer()), 64 * 1024 * 1024)
  const cleanZip = zipSync(parts, { level: 0 }).buffer as ArrayBuffer
  const mammoth = await import('mammoth')
  const result = await mammoth.convertToHtml(
    { arrayBuffer: cleanZip },
    { styleMap: ["br[type='page'] => hr:fresh"] },
  )
  return {
    html: result.value || '<p></p>',
    warnings: result.messages.map((m) => m.message),
  }
}

type RunProps = {
  bold?: boolean
  italic?: boolean
  underline?: boolean
  strike?: boolean
  color?: string
}

function buildRunXml(text: string, props: RunProps): string {
  if (!text) return ''
  const rPrParts: string[] = []
  if (props.bold) rPrParts.push('<w:b/>')
  if (props.italic) rPrParts.push('<w:i/>')
  if (props.underline) rPrParts.push('<w:u w:val="single"/>')
  if (props.strike) rPrParts.push('<w:strike/>')
  if (props.color) rPrParts.push(`<w:color w:val="${props.color}"/>`)
  const rPr = rPrParts.length ? `<w:rPr>${rPrParts.join('')}</w:rPr>` : ''
  const lines = text.split('\n')
  return lines
    .map((line, i) => {
      const br = i > 0 ? '<w:br/>' : ''
      return `<w:r>${rPr}${br}<w:t xml:space="preserve">${xmlEscape(line)}</w:t></w:r>`
    })
    .join('')
}

function parseHexColor(styleColor: string | undefined): string | undefined {
  if (!styleColor) return undefined
  const hex = /^#([0-9a-f]{6})$/i.exec(styleColor.trim())
  if (hex) return hex[1]!.toUpperCase()
  const rgb = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(styleColor.trim())
  if (rgb) {
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
      .map((n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  }
  return undefined
}

function collectRuns(node: Node, inherited: RunProps = {}): string {
  if (node.nodeType === 3) {
    return buildRunXml(node.textContent || '', inherited)
  }
  if (node.nodeType !== 1) return ''
  const el = node as HTMLElement
  const tag = el.tagName.toLowerCase()
  if (tag === 'br') return '<w:r><w:br/></w:r>'
  const next: RunProps = { ...inherited }
  if (tag === 'strong' || tag === 'b') next.bold = true
  if (tag === 'em' || tag === 'i') next.italic = true
  if (tag === 'u') next.underline = true
  if (tag === 's' || tag === 'del' || tag === 'strike') next.strike = true
  const color = parseHexColor(el.style?.color)
  if (color) next.color = color
  return Array.from(el.childNodes)
    .map((child) => collectRuns(child, next))
    .join('')
}

function alignmentXml(el: HTMLElement): string {
  const align = el.style?.textAlign?.toLowerCase()
  if (align === 'center') return '<w:jc w:val="center"/>'
  if (align === 'right') return '<w:jc w:val="right"/>'
  if (align === 'justify') return '<w:jc w:val="both"/>'
  return ''
}

function paragraphXml(innerRuns: string, options: { style?: string; rtl?: boolean; align?: string; indent?: boolean } = {}): string {
  const pPr: string[] = []
  if (options.style) pPr.push(`<w:pStyle w:val="${options.style}"/>`)
  if (options.rtl) pPr.push('<w:bidi/>')
  if (options.align) pPr.push(options.align)
  if (options.indent) pPr.push('<w:ind w:left="480"/>')
  const pPrXml = pPr.length ? `<w:pPr>${pPr.join('')}</w:pPr>` : ''
  return `<w:p>${pPrXml}${innerRuns}</w:p>`
}

function blockNodesToXml(container: ParentNode, defaultRtl: boolean): string {
  const out: string[] = []
  for (const child of Array.from(container.childNodes)) {
    if (child.nodeType === 3) {
      const text = (child.textContent || '').trim()
      if (text) out.push(paragraphXml(buildRunXml(text, {}), { rtl: defaultRtl }))
      continue
    }
    if (child.nodeType !== 1) continue
    const el = child as HTMLElement
    const tag = el.tagName.toLowerCase()
    const rtl = el.getAttribute('dir') === 'rtl' || (el.getAttribute('dir') !== 'ltr' && defaultRtl)
    const align = alignmentXml(el)

    if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
      const style = tag === 'h1' ? 'Heading1' : tag === 'h2' ? 'Heading2' : 'Heading3'
      out.push(paragraphXml(collectRuns(el, { bold: true }), { style, rtl, align }))
    } else if (tag === 'hr') {
      out.push('<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="CCCCCC"/></w:pBdr></w:pPr></w:p>')
    } else if (tag === 'blockquote') {
      out.push(paragraphXml(collectRuns(el, { italic: true }), { rtl, align, indent: true }))
    } else if (tag === 'ul' || tag === 'ol') {
      const items = Array.from(el.querySelectorAll(':scope > li'))
      items.forEach((li, idx) => {
        const prefix = tag === 'ol' ? `${idx + 1}. ` : '• '
        const runs = buildRunXml(prefix, { bold: true }) + collectRuns(li)
        out.push(paragraphXml(runs, { rtl, indent: true }))
      })
    } else if (tag === 'table') {
      const rows = Array.from(el.querySelectorAll('tr'))
      if (rows.length) {
        const trXml = rows
          .map((tr) => {
            const cells = Array.from(tr.querySelectorAll('th,td'))
            const tcXml = cells
              .map((cell) => {
                const isHeader = cell.tagName.toLowerCase() === 'th'
                const shd = isHeader ? '<w:shd w:val="clear" w:color="auto" w:fill="F3F4F6"/>' : ''
                const runs = collectRuns(cell, isHeader ? { bold: true } : {})
                return `<w:tc><w:tcPr>${shd}</w:tcPr>${paragraphXml(runs, { rtl })}</w:tc>`
              })
              .join('')
            return `<w:tr>${tcXml}</w:tr>`
          })
          .join('')
        out.push(
          `<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders>` +
            `<w:top w:val="single" w:sz="4" w:color="D1D5DB"/><w:bottom w:val="single" w:sz="4" w:color="D1D5DB"/>` +
            `<w:left w:val="single" w:sz="4" w:color="D1D5DB"/><w:right w:val="single" w:sz="4" w:color="D1D5DB"/>` +
            `<w:insideH w:val="single" w:sz="4" w:color="E5E7EB"/><w:insideV w:val="single" w:sz="4" w:color="E5E7EB"/>` +
            `</w:tblBorders></w:tblPr>${trXml}</w:tbl>`,
        )
      }
    } else if (tag === 'div' && el.querySelector('p,h1,h2,h3,ul,ol,table,div')) {
      out.push(blockNodesToXml(el, rtl))
    } else {
      out.push(paragraphXml(collectRuns(el), { rtl, align }))
    }
  }
  return out.join('')
}

export function htmlToDocx(html: string, options: { title?: string; rtl?: boolean } = {}): Uint8Array {
  const rtl = !!options.rtl
  let bodyXml = ''
  if (typeof DOMParser !== 'undefined') {
    const parsed = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html')
    const root = parsed.body.firstElementChild || parsed.body
    bodyXml = blockNodesToXml(root, rtl)
  } else {
    const plain = html.replace(/<[^>]+>/g, '\n').split(/\n+/).filter(Boolean)
    bodyXml = plain.map((line) => paragraphXml(buildRunXml(line, {}), { rtl })).join('')
  }
  if (!bodyXml) bodyXml = paragraphXml('')

  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
        `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
        `</Types>`,
    ),
    '_rels/.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
        `</Relationships>`,
    ),
    'word/_rels/document.xml.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        `</Relationships>`,
    ),
    'word/styles.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
        `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/>` +
        `<w:pPr><w:spacing w:after="140" w:line="276" w:lineRule="auto"/></w:pPr>` +
        `<w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:style>` +
        `<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/>` +
        `<w:pPr><w:spacing w:before="280" w:after="120"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/><w:szCs w:val="36"/></w:rPr></w:style>` +
        `<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/>` +
        `<w:pPr><w:spacing w:before="220" w:after="100"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr></w:style>` +
        `<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/>` +
        `<w:pPr><w:spacing w:before="180" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:style>` +
        `</w:styles>`,
    ),
    'word/document.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
        `<w:body>${bodyXml}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>` +
        `<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>`,
    ),
  }

  return zipSync(files, { level: 6 })
}

export function htmlToMarkdown(html: string): string {
  if (typeof DOMParser === 'undefined') {
    return html.replace(/<[^>]+>/g, '').trim()
  }
  const parsed = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html')
  const root = parsed.body.firstElementChild || parsed.body
  const walkInline = (node: Node): string => {
    if (node.nodeType === 3) return node.textContent || ''
    if (node.nodeType !== 1) return ''
    const el = node as HTMLElement
    const tag = el.tagName.toLowerCase()
    const inner = Array.from(el.childNodes).map(walkInline).join('')
    if (tag === 'strong' || tag === 'b') return inner ? `**${inner}**` : ''
    if (tag === 'em' || tag === 'i') return inner ? `*${inner}*` : ''
    if (tag === 's' || tag === 'del') return inner ? `~~${inner}~~` : ''
    if (tag === 'code') return inner ? `\`${inner}\`` : ''
    if (tag === 'a') return `[${inner}](${el.getAttribute('href') || ''})`
    if (tag === 'br') return '\n'
    return inner
  }
  const blocks: string[] = []
  for (const child of Array.from(root.childNodes)) {
    if (child.nodeType === 3) {
      const t = (child.textContent || '').trim()
      if (t) blocks.push(t)
      continue
    }
    if (child.nodeType !== 1) continue
    const el = child as HTMLElement
    const tag = el.tagName.toLowerCase()
    if (tag === 'h1') blocks.push(`# ${walkInline(el).trim()}`)
    else if (tag === 'h2') blocks.push(`## ${walkInline(el).trim()}`)
    else if (tag === 'h3') blocks.push(`### ${walkInline(el).trim()}`)
    else if (tag === 'hr') blocks.push('---')
    else if (tag === 'blockquote') blocks.push(`> ${walkInline(el).trim()}`)
    else if (tag === 'ul') {
      blocks.push(
        Array.from(el.querySelectorAll(':scope > li'))
          .map((li) => `- ${walkInline(li).trim()}`)
          .join('\n'),
      )
    } else if (tag === 'ol') {
      blocks.push(
        Array.from(el.querySelectorAll(':scope > li'))
          .map((li, i) => `${i + 1}. ${walkInline(li).trim()}`)
          .join('\n'),
      )
    } else if (tag === 'table') {
      const rows = Array.from(el.querySelectorAll('tr')).map((tr) =>
        Array.from(tr.querySelectorAll('th,td')).map((c) => walkInline(c).trim().replace(/\|/g, '\\|')),
      )
      if (rows.length) {
        const cols = Math.max(...rows.map((r) => r.length))
        const pad = (r: string[]) => Array.from({ length: cols }, (_, i) => r[i] ?? '')
        const header = `| ${pad(rows[0]!).join(' | ')} |`
        const sep = `| ${Array.from({ length: cols }, () => '---').join(' | ')} |`
        const rest = rows.slice(1).map((r) => `| ${pad(r).join(' | ')} |`)
        blocks.push([header, sep, ...rest].join('\n'))
      }
    } else {
      const text = walkInline(el).trim()
      if (text) blocks.push(text)
    }
  }
  return blocks.join('\n\n')
}
