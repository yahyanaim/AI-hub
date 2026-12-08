import { PDFArray, PDFDict, PDFName, PDFRef, PDFStream, type PDFDocument } from 'pdf-lib'

export function removePdfMetadata(document: PDFDocument) {
  const { context } = document
  const remove = new Set<PDFRef>()
  const info = context.trailerInfo.Info
  if (info instanceof PDFRef) remove.add(info)
  delete context.trailerInfo.Info
  delete context.trailerInfo.ID

  const metadata = PDFName.of('Metadata')
  const objects = context.enumerateIndirectObjects()
  const pending = objects.map(([, object]) => object)
  const visited = new Set()
  for (const [ref, object] of objects) {
    if (object instanceof PDFStream && object.dict.get(PDFName.of('Type')) === metadata)
      remove.add(ref)
  }
  // Walk direct dictionaries as well as the registered objects. PDF writers
  // may attach XMP to a page, image or form in addition to the catalog.
  while (pending.length) {
    const object = pending.pop()!
    if (visited.has(object)) continue
    visited.add(object)
    if (object instanceof PDFStream) pending.push(object.dict)
    else if (object instanceof PDFArray) pending.push(...object.asArray())
    else if (object instanceof PDFDict) {
      const value = object.get(metadata)
      if (value instanceof PDFRef) remove.add(value)
      object.delete(metadata)
      for (const [, child] of object.entries()) pending.push(child)
    }
  }
  for (const ref of remove) context.delete(ref)
}
