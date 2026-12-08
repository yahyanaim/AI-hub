import type { PdfEditorDocument } from '@/lib/kits/pdf-editor'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('aihubtools-kits-pdf-editor', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('drafts')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
export async function readPdfRecovery(): Promise<PdfEditorDocument | null> {
  const db = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction('drafts').objectStore('drafts').get('current')
      request.onsuccess = () => {
        const value = request.result as PdfEditorDocument | undefined
        resolve(
          value?.bytes instanceof Uint8Array &&
            value.bytes.length <= 128 * 1024 * 1024 &&
            Array.isArray(value.pages) &&
            value.pages.length > 0 &&
            value.pages.length <= 1000
            ? value
            : null,
        )
      }
      request.onerror = () => reject(request.error)
    })
  } finally {
    db.close()
  }
}
export async function writePdfRecovery(document: PdfEditorDocument | null) {
  const db = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction('drafts', 'readwrite')
      if (document) transaction.objectStore('drafts').put(document, 'current')
      else transaction.objectStore('drafts').delete('current')
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    db.close()
  }
}
