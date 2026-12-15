import type { LatexProject } from './project'

type StoredProject = { key: string; owner: string; project: LatexProject }
function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('aihubtools-latex-projects', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('projects', { keyPath: 'key' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () =>
      reject(new Error('Browser storage is unavailable. Export your project to keep a copy.'))
  })
}
export async function listLatexProjects(owner: string): Promise<LatexProject[]> {
  const db = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('projects', 'readonly')
      const request = tx.objectStore('projects').getAll()
      request.onsuccess = () =>
        resolve(
          (request.result as StoredProject[])
            .filter((row) => row.owner === owner)
            .map((row) => row.project)
            .sort((a, b) => b.updatedAt - a.updatedAt),
        )
      request.onerror = () => reject(request.error)
    })
  } finally {
    db.close()
  }
}
export async function saveLatexProject(owner: string, project: LatexProject) {
  const db = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('projects', 'readwrite')
      tx.objectStore('projects').put({
        key: `${owner}:${project.id}`,
        owner,
        project,
      } satisfies StoredProject)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}
export async function deleteLatexProject(owner: string, projectId: string) {
  const db = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('projects', 'readwrite')
      tx.objectStore('projects').delete(`${owner}:${projectId}`)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}
