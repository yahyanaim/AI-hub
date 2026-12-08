import {
  PDFDocument,
  StandardFonts,
  rgb,
  pushGraphicsState,
  popGraphicsState,
  concatTransformationMatrix,
  rectangle,
  clip,
  endPath,
  type PDFFont,
  type PDFPage,
  type PDFImage,
} from 'pdf-lib'
import { readOfficeArchive } from '../file-tools/core'
import { XMLParser } from 'fast-xml-parser'
import type { KitInput, KitResult } from '../types'
import { requireFile } from '../common'

// Independent PresentationML renderer. It never invokes macros, follows an
// external relationship or uploads the archive. Geometry uses 12,700 EMU/point.
type Xml = { name: string; attributes: Record<string, string>; children: Xml[]; text: string }
type Box = {
  x: number
  y: number
  width: number
  height: number
  rotation: number
  flipX: boolean
  flipY: boolean
}
type Space = { x: number; y: number; sx: number; sy: number }
type Color = { r: number; g: number; b: number; alpha: number }
type Relationship = { target: string; type: string; external: boolean }
type Part = { path: string; root: Xml; relations: Map<string, Relationship> }
type TextStyle = { size: number; bold: boolean; italic: boolean; color: Color; family: string }
type Fragment = { text: string; style: TextStyle; font: PDFFont; width: number }
type Line = {
  fragments: Fragment[]
  width: number
  height: number
  alignment: string
  last: boolean
  before: number
  after: number
  left: number
  available: number
}
export type PptxConversionOptions = {
  rasterizeImage?: (bytes: Uint8Array, mime: string) => Promise<Uint8Array>
}
export type PptxConversion = { bytes: Uint8Array; slideCount: number; warnings: string[] }
const EMU = 12700
const local = (name: string) => name.split(':').pop()!
const child = (node: Xml | undefined, name: string) =>
  node?.children.find((item) => local(item.name) === name)
const children = (node: Xml | undefined, name: string) =>
  node?.children.filter((item) => local(item.name) === name) || []
const attr = (node: Xml | undefined, name: string, fallback = '') =>
  node?.attributes[name] ??
  Object.entries(node?.attributes || {}).find(([key]) => local(key) === name)?.[1] ??
  fallback
const number = (value: string | undefined, fallback = 0) => {
  if (value === undefined || value === '') return fallback
  const n = Number(value)
  if (!Number.isFinite(n)) throw new Error('A presentation contains invalid numeric geometry.')
  return n
}
const allText = (node: Xml | undefined): string =>
  node ? node.text + node.children.map(allText).join('') : ''
const find = (node: Xml | undefined, name: string): Xml | undefined =>
  node &&
  (local(node.name) === name ? node : node.children.map((item) => find(item, name)).find(Boolean))
const isTrue = (value: string) => value === '1' || value === 'true'
const rgba = (hex: string): Color => {
  const value = /^[a-f\d]{6}$/i.test(hex) ? hex : '000000'
  return {
    r: parseInt(value.slice(0, 2), 16) / 255,
    g: parseInt(value.slice(2, 4), 16) / 255,
    b: parseInt(value.slice(4, 6), 16) / 255,
    alpha: 1,
  }
}
function readXml(bytes: Uint8Array): Xml {
  const source = new TextDecoder().decode(bytes)
  if (source.length > 16 * 1024 * 1024)
    throw new Error('An XML part exceeds the 16 MB rendering limit.')
  if (/<!DOCTYPE|<!ENTITY/i.test(source))
    throw new Error('DTD and custom entities are unsupported in presentation parts.')
  const parsed = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    attributeNamePrefix: '',
    parseTagValue: false,
    trimValues: false,
    ignoreDeclaration: true,
    commentPropName: '#comment',
  }).parse(source) as Record<string, unknown>[]
  function nodes(values: Record<string, unknown>[]): Xml[] {
    return values.flatMap((value) =>
      Object.entries(value)
        .filter(([key]) => key !== ':@' && key !== '#comment')
        .map(([name, content]) =>
          name === '#text'
            ? { name, attributes: {}, children: [], text: String(content) }
            : {
                name,
                attributes: (value[':@'] || {}) as Record<string, string>,
                children: Array.isArray(content) ? nodes(content) : [],
                text: '',
              },
        ),
    )
  }
  const root = nodes(parsed).find((node) => node.name !== '#text')
  if (!root) throw new Error('An XML presentation part is empty.')
  return root
}
const blankSpace: Space = { x: 0, y: 0, sx: 1, sy: 1 }
function shapeBox(shape: Xml, inherited: Xml[], space: Space): Box {
  const transform = [shape, ...inherited]
    .map((node) => child(child(node, 'spPr'), 'xfrm') || child(node, 'xfrm'))
    .find(Boolean)
  const offset = child(transform, 'off'),
    extent = child(transform, 'ext')
  return {
    x: space.x + (number(attr(offset, 'x')) / EMU) * space.sx,
    y: space.y + (number(attr(offset, 'y')) / EMU) * space.sy,
    width: (number(attr(extent, 'cx')) / EMU) * space.sx,
    height: (number(attr(extent, 'cy')) / EMU) * space.sy,
    rotation: number(attr(transform, 'rot')) / 60000,
    flipX: isTrue(attr(transform, 'flipH')),
    flipY: isTrue(attr(transform, 'flipV')),
  }
}
function withTransform(page: PDFPage, box: Box, draw: () => Promise<void> | void): Promise<void> {
  return (async () => {
    const angle = (-box.rotation * Math.PI) / 180,
      cx = box.x + box.width / 2,
      cy = page.getHeight() - box.y - box.height / 2
    const x = box.flipX ? -1 : 1,
      y = box.flipY ? -1 : 1,
      a = Math.cos(angle) * x,
      b = Math.sin(angle) * x,
      c = -Math.sin(angle) * y,
      d = Math.cos(angle) * y
    page.pushOperators(
      pushGraphicsState(),
      concatTransformationMatrix(a, b, c, d, cx - a * cx - c * cy, cy - b * cx - d * cy),
    )
    try {
      await draw()
    } finally {
      page.pushOperators(popGraphicsState())
    }
  })()
}
function placeholder(shape: Xml) {
  const ph = find(child(shape, 'nvSpPr') || child(shape, 'nvPicPr'), 'ph')
  return ph ? { index: attr(ph, 'idx'), type: attr(ph, 'type', 'obj') } : null
}
function inheritedShape(shape: Xml, root: Xml | undefined): Xml | undefined {
  const ph = placeholder(shape)
  if (!ph || !root) return undefined
  const candidates: Xml[] = []
  function walk(node: Xml) {
    if (['sp', 'pic'].includes(local(node.name))) candidates.push(node)
    for (const next of node.children) walk(next)
  }
  walk(root)
  return candidates.find((node) => {
    const candidate = placeholder(node)
    return candidate && (ph.index ? candidate.index === ph.index : candidate.type === ph.type)
  })
}

const maxPresentationBytes = 30 * 1024 * 1024
const maxSlides = 250
const maxSlideBytes = 4 * 1024 * 1024
const maxExpandedSlideBytes = 32 * 1024 * 1024

export async function convertPptxBytes(
  bytes: Uint8Array,
  options: PptxConversionOptions = {},
): Promise<PptxConversion> {
  if (bytes.length > maxPresentationBytes) throw new Error('Open a presentation below 30 MB.')
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b)
    throw new Error(
      'Choose an unencrypted .pptx ZIP presentation. Legacy or password-protected Office files cannot be rendered locally.',
    )
  // Preserve the existing slide limits while allowing bounded image and layout assets.
  const archive = await readOfficeArchive(bytes, 128 * 1024 * 1024, (entries) => {
    const slideEntries = entries.filter((entry) => /^ppt\/slides\/[^/]+\.xml$/i.test(entry.name))
    if (
      slideEntries.length > maxSlides ||
      slideEntries.some((entry) => entry.bytes > maxSlideBytes) ||
      slideEntries.reduce((sum, entry) => sum + entry.bytes, 0) > maxExpandedSlideBytes
    ) {
      throw new Error(
        'PPTX slide XML exceeds browser limits (250 slides, 4 MB per slide, 32 MB total).',
      )
    }
  })
  const warnings = new Set<string>(),
    warn = (message: string) => warnings.add(message)
  const parts = new Map<string, Part>()
  function resolve(part: string, target: string) {
    const path = decodeURIComponent(
      new URL(target, 'https://presentation.invalid/' + part).pathname,
    ).slice(1)
    if (path.startsWith('../')) throw new Error('An archive relationship leaves the presentation.')
    return path
  }
  function getPart(path: string): Part {
    const cached = parts.get(path)
    if (cached) return cached
    if (!Object.hasOwn(archive, path)) throw new Error(`The presentation is missing ${path}.`)
    const root = readXml(archive[path]!),
      at = path.lastIndexOf('/'),
      relPath = path.slice(0, at + 1) + '_rels/' + path.slice(at + 1) + '.rels',
      relations = new Map<string, Relationship>()
    if (Object.hasOwn(archive, relPath))
      for (const rel of children(readXml(archive[relPath]!), 'Relationship')) {
        const target = attr(rel, 'Target'),
          external = attr(rel, 'TargetMode').toLowerCase() === 'external'
        relations.set(attr(rel, 'Id'), {
          target: external ? target : resolve(path, target),
          type: attr(rel, 'Type'),
          external,
        })
      }
    const part = { path, root, relations }
    parts.set(path, part)
    return part
  }
  const linked = (part: Part, suffix: string) => {
    const relationship = [...part.relations.values()].find(
      (rel) => rel.type.endsWith('/' + suffix) && !rel.external,
    )
    return relationship ? getPart(relationship.target) : undefined
  }
  const presentation = getPart('ppt/presentation.xml'),
    size = child(presentation.root, 'sldSz'),
    width = number(attr(size, 'cx'), 9144000) / EMU,
    height = number(attr(size, 'cy'), 6858000) / EMU
  if (width < 1 || height < 1 || width > 20000 || height > 20000)
    throw new Error('The slide dimensions are outside the supported range.')
  const slideIds = children(child(presentation.root, 'sldIdLst'), 'sldId')
  if (!slideIds.length || slideIds.length > maxSlides)
    throw new Error('Use a presentation containing 1–250 slides.')
  const slides = slideIds.map((node) => {
    const id = Object.entries(node.attributes).find(
      ([key]) => key.includes(':') && local(key) === 'id',
    )?.[1]
    const relationship = id ? presentation.relations.get(id) : undefined
    if (!relationship || relationship.external)
      throw new Error('A slide relationship is missing or external.')
    if (!/^ppt\/slides\/[^/]+\.xml$/i.test(relationship.target))
      throw new Error('A slide relationship does not point to a slide XML part.')
    return getPart(relationship.target)
  })
  const pdf = await PDFDocument.create(),
    fonts = new Map<string, PDFFont>(),
    images = new Map<string, PDFImage>()
  pdf.setCreator('AIHubTools Kits')
  pdf.setProducer('AIHubTools PresentationML renderer')
  const core = Object.hasOwn(archive, 'docProps/core.xml')
    ? readXml(archive['docProps/core.xml']!)
    : undefined
  if (core) {
    pdf.setTitle(allText(child(core, 'title')))
    pdf.setAuthor(allText(child(core, 'creator')))
  }
  async function font(style: TextStyle) {
    const family = /courier|consolas|mono/i.test(style.family)
      ? 'Courier'
      : /times|georgia|(^|\s)serif/i.test(style.family)
        ? 'Times'
        : 'Helvetica'
    const key = family + ':' + style.bold + ':' + style.italic
    if (!fonts.has(key)) {
      const name =
        family === 'Times'
          ? style.bold
            ? style.italic
              ? StandardFonts.TimesRomanBoldItalic
              : StandardFonts.TimesRomanBold
            : style.italic
              ? StandardFonts.TimesRomanItalic
              : StandardFonts.TimesRoman
          : family === 'Courier'
            ? style.bold
              ? style.italic
                ? StandardFonts.CourierBoldOblique
                : StandardFonts.CourierBold
              : style.italic
                ? StandardFonts.CourierOblique
                : StandardFonts.Courier
            : style.bold
              ? style.italic
                ? StandardFonts.HelveticaBoldOblique
                : StandardFonts.HelveticaBold
              : style.italic
                ? StandardFonts.HelveticaOblique
                : StandardFonts.Helvetica
      fonts.set(key, await pdf.embedFont(name))
    }
    return fonts.get(key)!
  }
  const defaultTheme: Record<string, Color> = {
    dk1: rgba('000000'),
    lt1: rgba('ffffff'),
    dk2: rgba('172033'),
    lt2: rgba('eef2f7'),
    accent1: rgba('4472c4'),
    accent2: rgba('ed7d31'),
    accent3: rgba('a5a5a5'),
    accent4: rgba('ffc000'),
    accent5: rgba('5b9bd5'),
    accent6: rgba('70ad47'),
    hlink: rgba('0563c1'),
    folHlink: rgba('954f72'),
  }
  let theme = { ...defaultTheme }
  let colorMap: Record<string, string> = { tx1: 'dk1', tx2: 'dk2', bg1: 'lt1', bg2: 'lt2' }
  let majorFamily = 'Arial',
    minorFamily = 'Arial'
  function color(container: Xml | undefined, fallback?: Color): Color | undefined {
    if (!container) return fallback
    const source = container.children.find((node) =>
      ['srgbClr', 'schemeClr', 'sysClr', 'prstClr'].includes(local(node.name)),
    )
    if (!source) return fallback
    const kind = local(source.name),
      value = attr(source, 'val'),
      aliases = colorMap
    let selected =
      kind === 'srgbClr'
        ? rgba(value)
        : kind === 'sysClr'
          ? rgba(attr(source, 'lastClr', '000000'))
          : kind === 'schemeClr'
            ? theme[aliases[value] || value] || fallback || rgba('000000')
            : rgba(
                (
                  {
                    black: '000000',
                    white: 'ffffff',
                    red: 'ff0000',
                    blue: '0000ff',
                    green: '008000',
                    yellow: 'ffff00',
                  } as Record<string, string>
                )[value] || '000000',
              )
    selected = { ...selected }
    for (const modifier of source.children) {
      const amount = number(attr(modifier, 'val'), 100000) / 100000
      switch (local(modifier.name)) {
        case 'alpha':
          selected.alpha = amount
          break
        case 'tint':
          selected = {
            ...selected,
            r: selected.r + (1 - selected.r) * amount,
            g: selected.g + (1 - selected.g) * amount,
            b: selected.b + (1 - selected.b) * amount,
          }
          break
        case 'shade':
        case 'lumMod':
          selected = {
            ...selected,
            r: selected.r * amount,
            g: selected.g * amount,
            b: selected.b * amount,
          }
          break
        case 'lumOff':
          selected = {
            ...selected,
            r: Math.min(1, selected.r + amount),
            g: Math.min(1, selected.g + amount),
            b: Math.min(1, selected.b + amount),
          }
          break
      }
    }
    return selected
  }
  const pdfColor = (value: Color) =>
    rgb(
      Math.max(0, Math.min(1, value.r)),
      Math.max(0, Math.min(1, value.g)),
      Math.max(0, Math.min(1, value.b)),
    )
  async function image(part: Part, id: string): Promise<PDFImage | undefined> {
    const relation = part.relations.get(id)
    if (!relation || relation.external) {
      warn('External or missing images were not fetched.')
      return undefined
    }
    if (images.has(relation.target)) return images.get(relation.target)
    const data = archive[relation.target]
    if (!data) {
      warn('A referenced image is missing from the presentation.')
      return undefined
    }
    let result: PDFImage
    if (data[0] === 0x89 && data[1] === 0x50) result = await pdf.embedPng(data)
    else if (data[0] === 0xff && data[1] === 0xd8) result = await pdf.embedJpg(data)
    else {
      const extension = relation.target.split('.').pop()?.toLowerCase(),
        mime =
          extension === 'svg'
            ? 'image/svg+xml'
            : extension === 'gif'
              ? 'image/gif'
              : extension === 'webp'
                ? 'image/webp'
                : extension === 'bmp'
                  ? 'image/bmp'
                  : 'application/octet-stream'
      if (options.rasterizeImage)
        result = await pdf.embedPng(await options.rasterizeImage(data, mime))
      else if (typeof document !== 'undefined' && mime.startsWith('image/')) {
        const { loadImage, canvas, ctx, canvasBlob } = await import('../engines/image'),
          decoded = await loadImage(new Blob([data], { type: mime })),
          surface = canvas(decoded.naturalWidth, decoded.naturalHeight)
        ctx(surface).drawImage(decoded, 0, 0)
        result = await pdf.embedPng(await (await canvasBlob(surface, 'png')).arrayBuffer())
      } else {
        warn(
          `An image in ${extension || 'an unknown'} format could not be rendered; PNG and JPEG work directly.`,
        )
        return undefined
      }
    }
    images.set(relation.target, result)
    return result
  }
  async function measure(text: string, style: TextStyle, pdfFont: PDFFont): Promise<number> {
    try {
      return pdfFont.widthOfTextAtSize(text, style.size)
    } catch {
      if (typeof document !== 'undefined') {
        const canvas = document.createElement('canvas'),
          context = canvas.getContext('2d')
        if (context) {
          context.font = `${style.italic ? 'italic ' : ''}${style.bold ? 'bold ' : ''}${style.size}px ${style.family}`
          return context.measureText(text).width
        }
      }
      return Array.from(text).length * style.size * 0.6
    }
  }
  async function drawFragment(page: PDFPage, fragment: Fragment, x: number, y: number) {
    const { text, style, font: pdfFont } = fragment
    try {
      pdfFont.encodeText(text)
      page.drawText(text, {
        x,
        y,
        font: pdfFont,
        size: style.size,
        color: pdfColor(style.color),
        opacity: style.color.alpha,
      })
    } catch (error) {
      if (typeof document === 'undefined')
        throw new Error(
          'This presentation uses characters requiring the browser text renderer. Open the PPTX converter in the browser to preserve them.',
        )
      const canvas = document.createElement('canvas'),
        scale = 2,
        padding = style.size * 0.4
      canvas.width = Math.ceil((fragment.width + padding * 2) * scale)
      canvas.height = Math.ceil(style.size * 2 * scale)
      if (canvas.width > 8192 || canvas.height > 8192) throw error
      const context = canvas.getContext('2d')
      if (!context) throw error
      context.scale(scale, scale)
      context.font = `${style.italic ? 'italic ' : ''}${style.bold ? 'bold ' : ''}${style.size}px ${style.family}`
      context.fillStyle = `rgb(${style.color.r * 255} ${style.color.g * 255} ${style.color.b * 255})`
      context.globalAlpha = style.color.alpha
      context.textBaseline = 'alphabetic'
      context.fillText(text, padding, style.size * 1.4)
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error('Unicode text rendering failed.'))),
          'image/png',
        ),
      )
      const bitmap = await pdf.embedPng(await blob.arrayBuffer())
      page.drawImage(bitmap, {
        x: x - padding,
        y: y - style.size * 0.6,
        width: canvas.width / scale,
        height: canvas.height / scale,
      })
      warn(
        'Some non-Latin text was rasterized locally to preserve its characters; those fragments are not selectable.',
      )
      canvas.width = canvas.height = 0
    }
  }
  async function drawText(
    page: PDFPage,
    body: Xml | undefined,
    box: Box,
    inherit: Xml[] = [],
    defaultStyle?: Xml,
  ) {
    if (!body) return
    const bodyPr = child(body, 'bodyPr'),
      left = number(attr(bodyPr, 'lIns'), 91440) / EMU,
      right = number(attr(bodyPr, 'rIns'), 91440) / EMU,
      top = number(attr(bodyPr, 'tIns'), 45720) / EMU,
      bottom = number(attr(bodyPr, 'bIns'), 45720) / EMU
    const available = Math.max(1, box.width - left - right),
      scale = number(attr(child(bodyPr, 'normAutofit'), 'fontScale'), 100000) / 100000
    const inheritedBody = inherit.map((shape) => child(shape, 'txBody')).find(Boolean)
    const listStyle = child(body, 'lstStyle') || child(inheritedBody, 'lstStyle')
    const lines: Line[] = []
    for (const paragraph of children(body, 'p')) {
      const props = child(paragraph, 'pPr'),
        level = number(attr(props, 'lvl'))
      const defaultRun =
        child(props, 'defRPr') ||
        child(child(listStyle, `lvl${level + 1}pPr`), 'defRPr') ||
        (child(defaultStyle, `lvl${level + 1}pPr`) &&
          child(child(defaultStyle, `lvl${level + 1}pPr`), 'defRPr')) ||
        (child(children(inheritedBody, 'p')[0], 'pPr') &&
          child(child(children(inheritedBody, 'p')[0], 'pPr'), 'defRPr')) ||
        child(paragraph, 'endParaRPr')
      const alignment = attr(props, 'algn', 'l'),
        before = number(attr(child(child(props, 'spcBef'), 'spcPts'), 'val')) / 100,
        after = number(attr(child(child(props, 'spcAft'), 'spcPts'), 'val')) / 100
      const lineSpacing = child(props, 'lnSpc'),
        pct = number(attr(child(lineSpacing, 'spcPct'), 'val'), 120000) / 100000,
        exact = number(attr(child(lineSpacing, 'spcPts'), 'val')) / 100
      const marginLeft = number(attr(props, 'marL')) / EMU,
        marginRight = number(attr(props, 'marR')) / EMU,
        indent = number(attr(props, 'indent')) / EMU,
        paragraphWidth = Math.max(1, available - marginLeft - marginRight)
      const emptyHeight = exact || (number(attr(defaultRun, 'sz'), 1800) / 100) * scale * pct
      let line: Line = {
        fragments: [],
        width: 0,
        height: 0,
        alignment,
        last: false,
        before,
        after: 0,
        left: marginLeft + indent,
        available: Math.max(1, paragraphWidth - indent),
      }
      const finish = () => {
        if (!line.height) line.height = emptyHeight
        lines.push(line)
        line = {
          fragments: [],
          width: 0,
          height: 0,
          alignment,
          last: false,
          before: 0,
          after: 0,
          left: marginLeft,
          available: paragraphWidth,
        }
      }
      async function add(text: string, properties: Xml | undefined) {
        const propertiesChain = [properties, defaultRun].filter(Boolean) as Xml[]
        const property = (name: string, fallback = '') =>
          propertiesChain.map((node) => attr(node, name)).find((value) => value !== '') || fallback
        let family =
          propertiesChain.map((node) => attr(child(node, 'latin'), 'typeface')).find(Boolean) ||
          minorFamily
        if (family.startsWith('+mj')) family = majorFamily
        if (family.startsWith('+mn')) family = minorFamily
        const style: TextStyle = {
          size: Math.max(1, (number(property('sz', '1800')) / 100) * scale),
          bold: isTrue(property('b')),
          italic: isTrue(property('i')),
          family,
          color:
            propertiesChain.map((node) => color(child(node, 'solidFill'))).find(Boolean) ||
            theme.dk1!,
        }
        const pdfFont = await font(style)
        for (const token of text.replace(/\t/g, '    ').split(/(\n|[ ]+)/)) {
          if (!token) continue
          if (token === '\n') {
            finish()
            continue
          }
          const tokenWidth = await measure(token, style, pdfFont)
          if (tokenWidth > line.available && !/^ +$/.test(token)) {
            for (const character of Array.from(token)) {
              const charWidth = await measure(character, style, pdfFont)
              if (line.width + charWidth > line.available && line.fragments.length) finish()
              line.fragments.push({ text: character, style, font: pdfFont, width: charWidth })
              line.width += charWidth
              line.height = Math.max(line.height, exact || style.size * pct)
            }
          } else {
            if (line.width + tokenWidth > line.available && line.fragments.length) {
              finish()
              if (/^ +$/.test(token)) continue
            }
            line.fragments.push({ text: token, style, font: pdfFont, width: tokenWidth })
            line.width += tokenWidth
            line.height = Math.max(line.height, exact || style.size * pct)
          }
        }
      }
      const bullet = child(props, 'buChar')
      if (bullet) await add(attr(bullet, 'char', '•') + ' ', defaultRun)
      for (const item of paragraph.children) {
        const kind = local(item.name)
        if (kind === 'r' || kind === 'fld') await add(allText(child(item, 't')), child(item, 'rPr'))
        else if (kind === 'br') finish()
      }
      line.last = true
      line.after = after
      if (!line.height) line.height = emptyHeight
      lines.push(line)
    }
    const total = lines.reduce((sum, line) => sum + line.before + line.height + line.after, 0),
      anchor = attr(bodyPr, 'anchor', 't')
    let y =
      box.y +
      top +
      (anchor === 'ctr'
        ? Math.max(0, (box.height - top - bottom - total) / 2)
        : anchor === 'b'
          ? Math.max(0, box.height - top - bottom - total)
          : 0)
    if (total > box.height - top - bottom + 0.5)
      warn(
        'At least one text box overflows its saved bounds; review wrapping and font substitutions.',
      )
    for (const line of lines) {
      y += line.before
      let x =
        box.x +
        left +
        line.left +
        (line.alignment === 'ctr'
          ? (line.available - line.width) / 2
          : line.alignment === 'r'
            ? line.available - line.width
            : 0)
      const spaces = line.fragments.filter((fragment) => /^ +$/.test(fragment.text)).length,
        extra =
          line.alignment === 'just' && !line.last && spaces
            ? Math.max(0, (line.available - line.width) / spaces)
            : 0
      for (const fragment of line.fragments) {
        await drawFragment(page, fragment, x, height - y - fragment.style.size)
        x += fragment.width + (/^ +$/.test(fragment.text) ? extra : 0)
      }
      y += line.height + line.after
    }
  }
  async function drawShape(
    page: PDFPage,
    shape: Xml,
    part: Part,
    layout: Part | undefined,
    master: Part | undefined,
    space: Space,
  ) {
    const inherited = [
      inheritedShape(shape, layout?.root),
      inheritedShape(shape, master?.root),
    ].filter(Boolean) as Xml[]
    const box = shapeBox(shape, inherited, space)
    if (box.width < 0 || box.height < 0 || box.width > 20000 || box.height > 20000)
      throw new Error('A shape contains unsupported dimensions.')
    const kind = local(shape.name)
    await withTransform(page, box, async () => {
      if (kind === 'pic') {
        const fill = child(shape, 'blipFill'),
          id = attr(child(fill, 'blip'), 'embed'),
          bitmap = await image(part, id)
        if (bitmap) {
          const crop = child(fill, 'srcRect'),
            l = number(attr(crop, 'l')) / 100000,
            r = number(attr(crop, 'r')) / 100000,
            t = number(attr(crop, 't')) / 100000,
            b = number(attr(crop, 'b')) / 100000
          if (l + r >= 1 || t + b >= 1)
            throw new Error('A picture crop removes the complete image.')
          const iw = box.width / (1 - l - r),
            ih = box.height / (1 - t - b)
          page.pushOperators(
            pushGraphicsState(),
            rectangle(box.x, height - box.y - box.height, box.width, box.height),
            clip(),
            endPath(),
          )
          page.drawImage(bitmap, {
            x: box.x - l * iw,
            y: height - box.y + t * ih - ih,
            width: iw,
            height: ih,
          })
          page.pushOperators(popGraphicsState())
        }
        return
      }
      if (kind === 'graphicFrame') {
        const table = find(shape, 'tbl')
        if (table) {
          const rows = children(table, 'tr'),
            columns = children(child(table, 'tblGrid'), 'gridCol').map(
              (node) => number(attr(node, 'w')) / EMU,
            ),
            totalWidth = columns.reduce((sum, w) => sum + w, 0) || box.width,
            totalHeight =
              rows.reduce((sum, row) => sum + number(attr(row, 'h')) / EMU, 0) || box.height
          let y = box.y
          for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
            const row = rows[rowIndex]!,
              rowHeight = ((number(attr(row, 'h')) / EMU) * box.height) / totalHeight
            let x = box.x,
              col = 0
            for (const cell of children(row, 'tc')) {
              const span = Math.max(1, number(attr(cell, 'gridSpan'), 1)),
                cellWidth =
                  (columns.slice(col, col + span).reduce((sum, w) => sum + w, 0) * box.width) /
                  totalWidth
              if (!isTrue(attr(cell, 'hMerge')) && !isTrue(attr(cell, 'vMerge'))) {
                const props = child(cell, 'tcPr'),
                  fill = color(child(props, 'solidFill')),
                  rowSpan = Math.max(1, number(attr(cell, 'rowSpan'), 1)),
                  cellHeight =
                    (rows
                      .slice(rowIndex, rowIndex + rowSpan)
                      .reduce((sum, r) => sum + number(attr(r, 'h')) / EMU, 0) *
                      box.height) /
                    totalHeight
                page.drawRectangle({
                  x,
                  y: height - y - cellHeight,
                  width: cellWidth,
                  height: cellHeight,
                  color: fill ? pdfColor(fill) : undefined,
                  borderColor: rgb(0.7, 0.73, 0.78),
                  borderWidth: 0.5,
                })
                await drawText(page, child(cell, 'txBody'), {
                  x,
                  y,
                  width: cellWidth,
                  height: cellHeight,
                  rotation: 0,
                  flipX: false,
                  flipY: false,
                })
              }
              x += ((columns[col] || 0) * box.width) / totalWidth
              col++
            }
            y += rowHeight
          }
        } else
          warn(
            'Charts, SmartArt and embedded Office objects are not rendered by the local PresentationML renderer.',
          )
        return
      }
      const props = [shape, ...inherited]
        .map((node) => child(node, 'spPr'))
        .filter(Boolean) as Xml[]
      const findProperty = (name: string) => props.map((node) => child(node, name)).find(Boolean)
      const effectiveFill = props.find(
        (node) => child(node, 'noFill') || child(node, 'solidFill') || child(node, 'gradFill'),
      )
      const styleFill = child(child(shape, 'style'), 'fillRef')
      const fill = child(effectiveFill, 'noFill')
        ? undefined
        : color(child(effectiveFill, 'solidFill')) ||
          color(children(child(child(effectiveFill, 'gradFill'), 'gsLst'), 'gs')[0]) ||
          (number(attr(styleFill, 'idx')) > 0 ? color(styleFill) : undefined)
      if (findProperty('gradFill'))
        warn(
          'Gradient shape fills use the saved fallback color; Office gradient effects require review.',
        )
      if (findProperty('effectLst') || findProperty('scene3d') || findProperty('sp3d'))
        warn('Office shadows, lighting and 3D effects are not reproduced exactly.')
      const outline = findProperty('ln'),
        styleLine = child(child(shape, 'style'), 'lnRef'),
        stroke = child(outline, 'noFill')
          ? undefined
          : color(child(outline, 'solidFill')) ||
            (number(attr(styleLine, 'idx')) > 0 ? color(styleLine) : undefined),
        strokeWidth = number(attr(outline, 'w'), 12700) / EMU
      const geometry = attr(findProperty('prstGeom'), 'prst', 'rect'),
        x = box.x,
        y = height - box.y - box.height,
        w = box.width,
        h = box.height
      const drawOptions = {
        color: fill ? pdfColor(fill) : undefined,
        opacity: fill?.alpha,
        borderColor: stroke ? pdfColor(stroke) : undefined,
        borderWidth: stroke ? strokeWidth : 0,
        borderOpacity: stroke?.alpha,
      }
      if (geometry === 'line' || kind === 'cxnSp') {
        page.drawLine({
          start: { x, y: y + h },
          end: { x: x + w, y },
          color: stroke ? pdfColor(stroke) : rgb(0, 0, 0),
          thickness: strokeWidth,
        })
      } else if (fill || stroke) {
        if (geometry === 'ellipse')
          page.drawEllipse({
            x: x + w / 2,
            y: y + h / 2,
            xScale: w / 2,
            yScale: h / 2,
            ...drawOptions,
          })
        else if (geometry === 'rect')
          page.drawRectangle({ x, y, width: w, height: h, ...drawOptions })
        else {
          let path: string
          if (geometry === 'roundRect') {
            const r = Math.min(w, h) * 0.16
            path = `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`
          } else if (geometry === 'triangle') path = `M ${w / 2} 0 L ${w} ${h} L 0 ${h} Z`
          else if (geometry === 'rtTriangle') path = `M 0 0 L ${w} ${h} L 0 ${h} Z`
          else if (geometry === 'diamond')
            path = `M ${w / 2} 0 L ${w} ${h / 2} L ${w / 2} ${h} L 0 ${h / 2} Z`
          else if (geometry === 'chevron')
            path = `M 0 0 L ${w * 0.65} 0 L ${w} ${h / 2} L ${w * 0.65} ${h} L 0 ${h} L ${w * 0.35} ${h / 2} Z`
          else {
            path = `M 0 0 H ${w} V ${h} H 0 Z`
            warn(`The ${geometry} geometry uses a bounding-box fallback; review this slide.`)
          }
          page.drawSvgPath(path, { x, y: y + h, ...drawOptions })
        }
      }
      const ph = placeholder(shape),
        textStyle = child(
          child(master?.root, 'txStyles'),
          ph?.type === 'title' || ph?.type === 'ctrTitle'
            ? 'titleStyle'
            : ph
              ? 'bodyStyle'
              : 'otherStyle',
        )
      await drawText(page, child(shape, 'txBody'), box, inherited, textStyle)
    })
  }
  async function drawTree(
    page: PDFPage,
    tree: Xml | undefined,
    part: Part,
    layout: Part | undefined,
    master: Part | undefined,
    space: Space,
    skipPlaceholders = false,
  ) {
    for (const shape of tree?.children || []) {
      const kind = local(shape.name)
      if (isTrue(attr(find(child(shape, 'nvSpPr') || child(shape, 'nvPicPr'), 'cNvPr'), 'hidden')))
        continue
      if (skipPlaceholders && placeholder(shape)) continue
      if (kind === 'grpSp') {
        const transform = child(child(shape, 'grpSpPr'), 'xfrm'),
          off = child(transform, 'off'),
          ext = child(transform, 'ext'),
          childOff = child(transform, 'chOff'),
          childExt = child(transform, 'chExt')
        const box: Box = {
          x: space.x + (number(attr(off, 'x')) / EMU) * space.sx,
          y: space.y + (number(attr(off, 'y')) / EMU) * space.sy,
          width: (number(attr(ext, 'cx')) / EMU) * space.sx,
          height: (number(attr(ext, 'cy')) / EMU) * space.sy,
          rotation: number(attr(transform, 'rot')) / 60000,
          flipX: isTrue(attr(transform, 'flipH')),
          flipY: isTrue(attr(transform, 'flipV')),
        }
        const sx =
            box.width / (number(attr(childExt, 'cx'), number(attr(ext, 'cx'), EMU)) / EMU || 1),
          sy = box.height / (number(attr(childExt, 'cy'), number(attr(ext, 'cy'), EMU)) / EMU || 1)
        await withTransform(page, box, () =>
          drawTree(
            page,
            shape,
            part,
            layout,
            master,
            {
              x: box.x - (number(attr(childOff, 'x')) / EMU) * sx,
              y: box.y - (number(attr(childOff, 'y')) / EMU) * sy,
              sx,
              sy,
            },
            skipPlaceholders,
          ),
        )
      } else if (['sp', 'pic', 'cxnSp', 'graphicFrame'].includes(kind))
        await drawShape(page, shape, part, layout, master, space)
      else if (!['nvGrpSpPr', 'grpSpPr', 'extLst'].includes(kind) && !kind.startsWith('#'))
        warn(`The ${kind} slide element could not be reproduced.`)
    }
  }
  for (const slide of slides) {
    theme = { ...defaultTheme }
    colorMap = { tx1: 'dk1', tx2: 'dk2', bg1: 'lt1', bg2: 'lt2' }
    majorFamily = 'Arial'
    minorFamily = 'Arial'
    const layout = linked(slide, 'slideLayout'),
      master = layout ? linked(layout, 'slideMaster') : undefined,
      themePart = master ? linked(master, 'theme') : undefined
    for (const node of [
      child(master?.root, 'clrMap'),
      child(child(layout?.root, 'clrMapOvr'), 'overrideClrMapping'),
      child(child(slide.root, 'clrMapOvr'), 'overrideClrMapping'),
    ])
      if (node) colorMap = { ...colorMap, ...node.attributes }
    if (themePart) {
      const scheme = find(themePart.root, 'clrScheme')
      for (const value of scheme?.children || []) {
        const selected = color(value)
        if (selected) theme[local(value.name)] = selected
      }
      const fontScheme = find(themePart.root, 'fontScheme')
      majorFamily = attr(child(child(fontScheme, 'majorFont'), 'latin'), 'typeface', 'Arial')
      minorFamily = attr(child(child(fontScheme, 'minorFont'), 'latin'), 'typeface', 'Arial')
    }
    const page = pdf.addPage([width, height])
    const background =
      [slide, layout, master]
        .filter(Boolean)
        .map((part) =>
          color(
            child(child(child((part as Part).root, 'cSld'), 'bg'), 'bgPr') &&
              child(child(child(child((part as Part).root, 'cSld'), 'bg'), 'bgPr'), 'solidFill'),
          ),
        )
        .find(Boolean) || theme.lt1!
    page.drawRectangle({ x: 0, y: 0, width, height, color: pdfColor(background) })
    if (attr(slide.root, 'showMasterSp', '1') !== '0' && master)
      await drawTree(
        page,
        child(child(master.root, 'cSld'), 'spTree'),
        master,
        undefined,
        master,
        blankSpace,
        true,
      )
    if (layout)
      await drawTree(
        page,
        child(child(layout.root, 'cSld'), 'spTree'),
        layout,
        undefined,
        master,
        blankSpace,
        true,
      )
    await drawTree(
      page,
      child(child(slide.root, 'cSld'), 'spTree'),
      slide,
      layout,
      master,
      blankSpace,
    )
  }
  warn(
    'Office fonts are substituted with PDF built-ins where possible; wrapping, complex effects, charts and SmartArt may differ from PowerPoint.',
  )
  return { bytes: await pdf.save(), slideCount: slides.length, warnings: [...warnings] }
}

export async function pptxToPdf(input: KitInput): Promise<KitResult> {
  const file = requireFile(input)
  if (file.size > maxPresentationBytes) throw new Error('Open a presentation below 30 MB.')
  if (!/\.pptx$/i.test(file.name))
    throw new Error('Choose a .pptx presentation. Legacy .ppt binary files are unsupported.')
  const converted = await convertPptxBytes(new Uint8Array(await file.arrayBuffer()))
  return {
    files: [
      {
        name: file.name.replace(/\.pptx$/i, '.pdf'),
        blob: new Blob([converted.bytes], { type: 'application/pdf' }),
      },
    ],
    text: JSON.stringify({ slides: converted.slideCount, warnings: converted.warnings }, null, 2),
  }
}
