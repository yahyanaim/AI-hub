import type { KitInput } from '../types'
import { escapeHtml, inputText, requireFile } from '../common'

export type PrintOptions = {
  paper?: string
  landscape?: boolean
  margin?: number
  fontSize?: number
}
export type PrintDocument = { html: string; title: string; warnings: string[] }
const tags = new Set(
  'a abbr address article aside b bdi bdo blockquote br caption cite code col colgroup dd del details div dl dt em figcaption figure footer h1 h2 h3 h4 h5 h6 header hr i img ins kbd li main mark nav ol p pre q s samp section small span strong sub summary sup table tbody td tfoot th thead time tr u ul var wbr'.split(
    ' ',
  ),
)
const dangerous =
  'script,iframe,frame,frameset,object,embed,applet,svg,math,template,form,input,button,select,textarea,link,meta,base,audio,video,source,track'
export function sanitizePrintHtml(source: string, options: PrintOptions = {}): PrintDocument {
  if (source.length > 2_000_000) throw new Error('Keep document source under 2 MB.')
  // The template contents have an inert owner document. Resource-bearing tags
  // cannot start requests before we remove them.
  const template = document.createElement('template')
  template.innerHTML = source
  const parsed = template.content
  const body = parsed.querySelector('body') || parsed
  const title = (parsed.querySelector('title')?.textContent || 'Document').slice(0, 200)
  if (parsed.querySelectorAll('*').length > 50_000)
    throw new Error('This document has too many elements.')
  const warnings: string[] = []
  if (parsed.querySelector('script,iframe,object,embed,form'))
    warnings.push('Active content was removed.')
  if (parsed.querySelector('link[href],img[src]:not([src^="data:"])'))
    warnings.push(
      'External stylesheets and images are omitted. Embed images as data URLs to include them.',
    )
  const cleanCss = (value: string) =>
    value
      .replace(/@import\b[^;]*(?:;|$)/gi, '')
      .replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (_whole, _quote, url: string) =>
        /^(?:data:(?:image\/(?:png|jpe?g|webp|gif)|font\/[\w.+-]+|application\/font-woff);base64,[a-z\d+/=\s]+|#[\w-]+)$/i.test(
          url.trim(),
        )
          ? `url("${url.trim()}")`
          : 'none',
      )
      .replace(/(?:expression|behavior|-moz-binding)\s*[:(][^;}]*/gi, '')
      .replace(/<\/?style/gi, '')
  const styles = Array.from(parsed.querySelectorAll('style'), (node) =>
    cleanCss(node.textContent || ''),
  ).join('\n')
  parsed.querySelectorAll(dangerous + ',style,title,head').forEach((node) => node.remove())
  for (const element of Array.from(body.querySelectorAll('*'))) {
    if (!tags.has(element.tagName.toLowerCase())) {
      element.replaceWith(...Array.from(element.childNodes))
      continue
    }
    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name.toLowerCase(),
        value = attribute.value
      if (name === 'style') element.setAttribute(name, cleanCss(value))
      else if (
        name === 'src' &&
        element.tagName.toLowerCase() === 'img' &&
        /^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z\d+/=\s]+$/i.test(value)
      )
        continue
      else if (name === 'href' && /^#[\w-]+$/.test(value)) continue
      else if (
        [
          'class',
          'id',
          'title',
          'lang',
          'dir',
          'alt',
          'colspan',
          'rowspan',
          'width',
          'height',
          'start',
          'reversed',
          'scope',
          'open',
        ].includes(name)
      )
        continue
      else element.removeAttribute(attribute.name)
    }
  }
  const serialized = parsed.ownerDocument.createElement('div')
  serialized.append(...Array.from(body.childNodes))
  const paper = ['A4', 'Letter', 'A3', 'A5', 'Legal'].includes(options.paper || '')
      ? options.paper
      : 'A4',
    margin = options.margin ?? 18,
    fontSize = options.fontSize ?? 12
  if (
    !Number.isFinite(margin) ||
    margin < 0 ||
    margin > 80 ||
    !Number.isFinite(fontSize) ||
    fontSize < 6 ||
    fontSize > 72
  )
    throw new Error('Use margins from 0–80 mm and a font size from 6–72 pt.')
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'"><title>${escapeHtml(title)}</title><style>html{color-scheme:light}body{background:#fff;color:#202124;font:${fontSize}pt/1.5 system-ui,sans-serif;overflow-wrap:anywhere;margin:0;padding:24px}img{max-width:100%;height:auto}table{border-collapse:collapse;max-width:100%}td,th{border:1px solid #ddd;padding:6px}pre{white-space:pre-wrap}blockquote{border-left:3px solid #ddd;margin-left:0;padding-left:16px}.page-break{display:block;height:0;border:0;padding:0;margin:0;break-before:page;page-break-before:always}@page{size:${paper}${options.landscape ? ' landscape' : ''};margin:${margin}mm}@media print{body{padding:0}h1,h2,h3{break-after:avoid}tr,img{break-inside:avoid}}\n${styles}</style></head><body>${serialized.innerHTML}</body></html>`
  return { html, title, warnings }
}

export async function preparePrintDocument(
  slug: string,
  input: KitInput,
  options: PrintOptions = {},
  convertDocx?: (
    arrayBuffer: ArrayBuffer,
  ) => Promise<{ value: string; messages: { message: string }[] }>,
): Promise<PrintDocument> {
  let html: string,
    warnings: string[] = []
  if (slug === 'docx-to-pdf') {
    const file = requireFile(input)
    if (file.size > 16 * 1024 * 1024) throw new Error('Choose a DOCX file smaller than 16 MB.')
    const { readOfficeArchive } = await import('../file-tools/core')
    const parts = await readOfficeArchive(
      new Uint8Array(await file.arrayBuffer()),
      64 * 1024 * 1024,
    )
    const { zipSync } = await import('fflate')
    const arrayBuffer = zipSync(parts, { level: 0 }).buffer as ArrayBuffer
    const result = convertDocx
      ? await convertDocx(arrayBuffer)
      : await (
          await import('mammoth')
        ).convertToHtml({ arrayBuffer }, { styleMap: ["br[type='page'] => hr.page-break:fresh"] })
    html = `<html><head><title>${escapeHtml(file.name.replace(/\.docx$/i, ''))}</title></head><body>${result.value}</body></html>`
    warnings = result.messages.map((message) => message.message)
  } else if (slug === 'xlsx-to-pdf') {
    const file = requireFile(input)
    const { readWorkbook, workbookToHtml } = await import('../office/xlsx')
    const wb = await readWorkbook(file)
    html = workbookToHtml(wb)
  } else if (slug === 'text-to-pdf') {
    html = `<pre>${escapeHtml(await inputText(input))}</pre>`
  } else if (slug === 'markdown-to-pdf') {
    const source = await inputText(input)
    if (source.length > 2_000_000) throw new Error('Keep Markdown under 2 MB.')
    const { marked } = await import('marked')
    html = await marked.parse(source, { async: false, gfm: true })
  } else html = await inputText(input)
  const result = sanitizePrintHtml(html, options)
  return { ...result, warnings: [...new Set([...warnings, ...result.warnings])] }
}
