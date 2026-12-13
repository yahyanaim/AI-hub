import type { Meeting } from './model'
export type Listing = Pick<Meeting, 'id' | 'name' | 'created' | 'duration'>

function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('aihub-meeting-studio', 1)
    request.onupgradeneeded = () => {
      for (const name of ['index', 'meetings'])
        request.result.createObjectStore(name, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function run<T>(
  mode: IDBTransactionMode,
  fn: (records: IDBObjectStore, list: IDBObjectStore) => IDBRequest<T>,
) {
  const db = await database()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(['meetings', 'index'], mode)
      tx.onabort = () => reject(tx.error)
      tx.onerror = () => reject(tx.error)
      const request = fn(tx.objectStore('meetings'), tx.objectStore('index'))
      tx.oncomplete = () => resolve(request.result)
    })
  } finally {
    db.close()
  }
}

export const history = {
  async list(): Promise<Listing[]> {
    const entries = await run('readonly', (_, list) => list.getAll())
    return entries.sort((a, b) => b.created - a.created)
  },
  open: (id: string): Promise<Meeting | undefined> => run('readonly', (records) => records.get(id)),
  save: (meeting: Meeting) =>
    run('readwrite', (records, list) => {
      const { id, name, created, duration } = meeting
      list.put({ id, name, created, duration })
      return records.put(meeting)
    }),
  remove: (id: string) =>
    run('readwrite', (records, list) => {
      list.delete(id)
      return records.delete(id)
    }),
  clear: () =>
    run('readwrite', (records, list) => {
      list.clear()
      return records.clear()
    }),
}
