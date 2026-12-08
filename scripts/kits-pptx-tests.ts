import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { zipSync, strToU8 } from 'fflate'
import { PDFDocument, PDFRawStream, PDFArray, PDFName, decodePDFRawStream } from 'pdf-lib'
import { convertPptxBytes, pptxToPdf } from '../lib/kits/pdf-tools/pptx'

const EMU = 12700,
  px = (value: number) => String(value * EMU)
const ns =
  'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
const emptyGroup =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>'
const xfrm = (x: number, y: number, w: number, h: number) =>
  `<a:xfrm><a:off x="${px(x)}" y="${px(y)}"/><a:ext cx="${px(w)}" cy="${px(h)}"/></a:xfrm>`
const text = (value: string, size = 20) =>
  `<a:p><a:r><a:rPr sz="${size * 100}"/><a:t>${value}</a:t></a:r></a:p>`
const shape = (name: string, geometry: string, body = '', extra = '') =>
  `<p:sp><p:nvSpPr><p:cNvPr id="2" name="${name}"/><p:cNvSpPr/><p:nvPr>${extra}</p:nvPr></p:nvSpPr><p:spPr>${geometry}</p:spPr>${body ? `<p:txBody><a:bodyPr/><a:lstStyle/>${body}</p:txBody>` : ''}</p:sp>`
const slide = (content: string) =>
  `<?xml version="1.0"?><p:sld ${ns}><p:cSld><p:spTree>${emptyGroup}${content}</p:spTree></p:cSld></p:sld>`
const rels = (values: string) =>
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${values}</Relationships>`
const rel = (id: string, type: string, target: string, external = false) =>
  `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"${external ? ' TargetMode="External"' : ''}/>`
function fixture(extra: Record<string, string> = {}) {
  const archive: Record<string, Uint8Array> = {}
  const files: Record<string, string> = {
    '[Content_Types].xml':
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/><Override PartName="/ppt/slides/slide2.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/></Types>',
    '_rels/.rels': rels(rel('rId1', 'officeDocument', 'ppt/presentation.xml')),
    'docProps/core.xml':
      '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Positioned Fixture</dc:title><dc:creator>AIHubTools test</dc:creator></cp:coreProperties>',
    'ppt/presentation.xml': `<p:presentation ${ns}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster"/></p:sldMasterIdLst><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId1"/></p:sldIdLst><p:sldSz cx="${px(720)}" cy="${px(405)}"/></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': rels(
      rel('rId1', 'slide', 'slides/slide1.xml') +
        rel('rId2', 'slide', 'slides/slide2.xml') +
        rel('rIdMaster', 'slideMaster', 'slideMasters/slideMaster1.xml'),
    ),
    'ppt/slides/slide1.xml': slide(
      shape('Title', '', text('FIRST'), '<p:ph type="title" idx="0"/>') +
        `<p:pic><p:nvPicPr><p:cNvPr id="3" name="Picture"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdImage"/><a:srcRect l="10000" r="10000"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(500, 100, 100, 100)}</p:spPr></p:pic>` +
        shape(
          'Ellipse',
          xfrm(30, 130, 60, 40) +
            '<a:prstGeom prst="ellipse"/><a:solidFill><a:schemeClr val="accent1"/></a:solidFill>',
        ) +
        `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="5" name="Group"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="${px(360)}" y="${px(200)}"/><a:ext cx="${px(120)}" cy="${px(80)}"/><a:chOff x="0" y="0"/><a:chExt cx="${px(60)}" cy="${px(40)}"/></a:xfrm></p:grpSpPr>${shape('Grouped', xfrm(10, 5, 20, 10) + '<a:solidFill><a:srgbClr val="00ff00"/></a:solidFill>')}</p:grpSp>`,
    ),
    'ppt/slides/_rels/slide1.xml.rels': rels(
      rel('rIdLayout', 'slideLayout', '../slideLayouts/slideLayout1.xml') +
        rel('rIdImage', 'image', '../media/image1.png'),
    ),
    'ppt/slides/slide2.xml': slide(
      shape('Second', xfrm(90, 90, 400, 60), text('SECOND')) +
        shape(
          'Small',
          xfrm(90, 180, 400, 80),
          '<a:p><a:r><a:rPr sz="900"/><a:t>SmallA</a:t></a:r><a:br/><a:r><a:rPr sz="900"/><a:t>SmallB</a:t></a:r></a:p>',
        ) +
        `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="8" name="Table"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${px(100)}" y="${px(280)}"/><a:ext cx="${px(300)}" cy="${px(80)}"/></p:xfrm><a:graphic><a:graphicData><a:tbl><a:tblPr/><a:tblGrid><a:gridCol w="${px(150)}"/><a:gridCol w="${px(150)}"/></a:tblGrid><a:tr h="${px(80)}"><a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${text('CellA', 14)}</a:txBody><a:tcPr><a:solidFill><a:srgbClr val="ff0000"/></a:solidFill></a:tcPr></a:tc><a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${text('CellB', 14)}</a:txBody><a:tcPr><a:solidFill><a:srgbClr val="00ff00"/></a:solidFill></a:tcPr></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`,
    ),
    'ppt/slides/_rels/slide2.xml.rels': rels(
      rel('rIdLayout', 'slideLayout', '../slideLayouts/slideLayout1.xml'),
    ),
    'ppt/slideLayouts/slideLayout1.xml': `<p:sldLayout ${ns} type="title"><p:cSld><p:spTree>${emptyGroup}${shape('InheritedTitle', xfrm(72, 36, 400, 100), '', '<p:ph type="title" idx="0"/>')}</p:spTree></p:cSld></p:sldLayout>`,
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels': rels(
      rel('rIdMaster', 'slideMaster', '../slideMasters/slideMaster1.xml'),
    ),
    'ppt/slideMasters/slideMaster1.xml': `<p:sldMaster ${ns}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="fefefd"/></a:solidFill></p:bgPr></p:bg><p:spTree>${emptyGroup}${shape('MasterBrand', xfrm(0, 0, 720, 20) + '<a:solidFill><a:srgbClr val="ff6b00"/></a:solidFill>')}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" accent1="accent1"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rIdLayout"/></p:sldLayoutIdLst><p:txStyles/></p:sldMaster>`,
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': rels(
      rel('rIdTheme', 'theme', '../theme/theme1.xml') +
        rel('rIdLayout', 'slideLayout', '../slideLayouts/slideLayout1.xml'),
    ),
    'ppt/theme/theme1.xml':
      '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:themeElements><a:clrScheme name="Test"><a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="ffffff"/></a:lt1><a:accent1><a:srgbClr val="112233"/></a:accent1></a:clrScheme><a:fontScheme name="Test"><a:majorFont><a:latin typeface="Arial"/></a:majorFont><a:minorFont><a:latin typeface="Arial"/></a:minorFont></a:fontScheme></a:themeElements></a:theme>',
    ...extra,
  }
  for (const [name, content] of Object.entries(files)) archive[name] = strToU8(content)
  archive['ppt/media/image1.png'] = new Uint8Array(readFileSync('public/logos/grok.png'))
  return zipSync(archive)
}
function streams(pdf: PDFDocument, page: number) {
  const contents = pdf.getPage(page).node.Contents()
  if (!contents) return ''
  const raw = pdf.context.lookup(contents)
  const values =
    raw instanceof PDFRawStream
      ? [raw]
      : raw instanceof PDFArray
        ? raw.asArray().map((value) => pdf.context.lookup(value))
        : []
  return values
    .flatMap((value) =>
      value instanceof PDFRawStream
        ? [Buffer.from(decodePDFRawStream(value).decode()).toString('latin1')]
        : [],
    )
    .join('\n')
}
function rectangleAt(stream: string, x: number, y: number, width: number, height: number) {
  return stream.includes(
    `1 0 0 1 ${x} ${y} cm\n1 0 0 1 0 0 cm\n1 0 0 1 0 0 cm\n0 0 m\n0 ${height} l\n${width} ${height} l\n${width} 0 l`,
  )
}
function draws(text: string) {
  return Array.from(
    text.matchAll(/1 0 0 1 ([\d.-]+) ([\d.-]+) Tm\s*<([\da-f]+)> Tj/gi),
    (match) => ({
      x: Number(match[1]),
      y: Number(match[2]),
      text: Buffer.from(match[3]!, 'hex').toString('latin1'),
    }),
  )
}
let checks = 0
async function check(label: string, run: () => unknown) {
  await run()
  checks++
  console.log(`ok    ${label}`)
}
async function main() {
  const result = await convertPptxBytes(fixture()),
    pdf = await PDFDocument.load(result.bytes),
    first = streams(pdf, 0),
    second = streams(pdf, 1)
  await check(
    'a real PPTX ZIP exports one original slide per PDF page in presentation order',
    () => {
      assert.equal(result.slideCount, 2)
      assert.equal(pdf.getPageCount(), 2)
      for (const page of pdf.getPages()) {
        assert.equal(page.getWidth(), 720)
        assert.equal(page.getHeight(), 405)
      }
      assert.ok(draws(first).some((item) => item.text === 'SECOND'))
      assert.ok(draws(second).some((item) => item.text === 'FIRST'))
      assert.equal(pdf.getTitle(), 'Positioned Fixture')
      assert.equal(pdf.getAuthor(), 'AIHubTools test')
    },
  )
  await check(
    'placeholder text inherits its saved layout geometry instead of flattening into an article',
    () => {
      const title = draws(second).find((item) => item.text === 'FIRST')!
      assert.ok(title)
      assert.ok(Math.abs(title.x - 79.2) < 0.01)
      assert.ok(Math.abs(title.y - 345.4) < 0.01)
    },
  )
  await check('small text line spacing uses its actual run size', () => {
    const items = draws(first),
      a = items.find((item) => item.text === 'SmallA')!,
      b = items.find((item) => item.text === 'SmallB')!
    assert.ok(a && b)
    assert.ok(Math.abs(a.y - b.y - 10.8) < 0.01)
  })
  await check('master backgrounds, branded shapes and theme colors are rendered', () => {
    assert.ok(rectangleAt(first, 0, 385, 720, 20))
    assert.ok(rectangleAt(second, 0, 385, 720, 20))
    assert.ok(second.includes(`${17 / 255} ${34 / 255} ${51 / 255} rg`))
  })
  await check('pictures retain their placement, image resources and native crop clipping', () => {
    const images = pdf.context
      .enumerateIndirectObjects()
      .filter(
        ([, object]) =>
          object instanceof PDFRawStream &&
          object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'),
      )
    assert.ok(images.length > 0)
    assert.ok(second.includes('500 205 100 100 re'))
    assert.ok(second.includes('W\nn'))
  })
  await check('group child offsets and extents scale actual shape coordinates', () =>
    assert.ok(rectangleAt(second, 380, 175, 40, 20)),
  )
  await check('positioned table cells preserve their separate text columns', () => {
    const items = draws(first),
      a = items.find((item) => item.text === 'CellA')!,
      b = items.find((item) => item.text === 'CellB')!
    assert.ok(a && b)
    assert.ok(Math.abs(b.x - a.x - 150) < 0.01)
  })
  await check(
    'external images are skipped without any outbound fetch and are explicitly reported',
    async () => {
      const external = await convertPptxBytes(
        fixture({
          'ppt/slides/_rels/slide1.xml.rels': rels(
            rel('rIdImage', 'image', 'https://example.test/secret.png', true),
          ),
        }),
      )
      assert.ok(external.warnings.some((warning) => warning.includes('External')))
    },
  )
  await check('unsupported graphic features generate visible conversion warnings', async () => {
    const chart = `<p:graphicFrame><p:xfrm><a:off x="0" y="0"/><a:ext cx="${px(100)}" cy="${px(100)}"/></p:xfrm><a:graphic><a:graphicData uri="chart"/></a:graphic></p:graphicFrame>`
    const converted = await convertPptxBytes(fixture({ 'ppt/slides/slide2.xml': slide(chart) }))
    assert.ok(converted.warnings.some((warning) => warning.includes('Charts')))
  })
  await check(
    'DTD/custom entities and encrypted/legacy input are rejected before rendering',
    async () => {
      await assert.rejects(
        () =>
          convertPptxBytes(
            fixture({ 'ppt/slides/slide1.xml': '<!DOCTYPE x [<!ENTITY bad "x">]><p:sld/>' }),
          ),
        /DTD/,
      )
      await assert.rejects(
        () => convertPptxBytes(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])),
        /unencrypted/,
      )
      await assert.rejects(
        () =>
          pptxToPdf({
            text: '',
            secondary: '',
            files: [new File(['legacy'], 'old.ppt')],
            options: {},
          }),
        /Legacy/,
      )
    },
  )
  await check(
    'the Kit adapter exports an actual PDF with disclosed rendering boundaries',
    async () => {
      const output = await pptxToPdf({
        text: '',
        secondary: '',
        files: [new File([fixture()], 'slides.pptx')],
        options: {},
      })
      assert.equal(output.files![0]!.name, 'slides.pdf')
      assert.equal(output.files![0]!.blob.type, 'application/pdf')
      assert.ok(
        (await PDFDocument.load(await output.files![0]!.blob.arrayBuffer())).getPageCount() === 2,
      )
      assert.ok(JSON.parse(output.text!).warnings.length)
    },
  )
  console.log(
    `\n${checks} PPTX layout/export scenarios passed using a real zipped PresentationML fixture.`,
  )
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
