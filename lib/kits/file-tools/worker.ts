import { extractZipEntries, folderSummary, hexView, zipDirectory } from './core'
import { zipFiles } from '../engines/files'
import type { FileToolRequest } from './protocol'
let bytes: Uint8Array | undefined
let searchCache: { key: string; matches: number[]; truncated: boolean } | undefined
async function load(file?: File) {
  if (!bytes) {
    if (!file) throw new Error('Open a file first.')
    if (file.size > 128 * 1024 * 1024) throw new Error('Open a file smaller than 128 MB.')
    bytes = new Uint8Array(await file.arrayBuffer())
  }
  return bytes
}
self.onmessage = async ({ data }) => {
  const request = data.request as FileToolRequest
  try {
    let result: unknown
    if (request.kind === 'open') {
      bytes = undefined
      searchCache = undefined
      const source = await load(request.file)
      result =
        request.mode === 'zip'
          ? zipDirectory(source)
          : hexView(source, { text: '', secondary: '', files: [], options: { hexOutput: 'json' } })
    } else if (request.kind === 'hex') {
      const key = JSON.stringify([
          request.options.search,
          request.options.searchMode,
          request.options.searchStart,
        ]),
        value = hexView(
          await load(request.file),
          { text: '', secondary: '', files: [], options: request.options },
          searchCache?.key === key ? searchCache : undefined,
        )
      searchCache = { key, matches: value.matches, truncated: value.matchesTruncated }
      result = value
    } else if (request.kind === 'extract')
      result = await extractZipEntries(await load(request.file), request.names)
    else if (request.kind === 'folder') result = folderSummary(request.files, request.paths)
    else
      result = await zipFiles(
        request.files.map((file, index) => ({
          name: request.paths?.[index] || file.webkitRelativePath || file.name,
          blob: file,
        })),
      )
    self.postMessage({ id: data.id, result })
  } catch (error) {
    self.postMessage({
      id: data.id,
      error: error instanceof Error ? error.message : 'Could not process the file.',
    })
  }
}
