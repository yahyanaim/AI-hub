// Files stay in memory during client-side navigation and are consumed once by the workspace.
let pending: { slug: string; files: File[]; expires: number } | undefined
let expiryTimer: ReturnType<typeof setTimeout> | undefined

export function validateKitFiles(files: File[]) {
  if (!files.length) return 'Choose at least one file.'
  if (files.length > 100 || files.reduce((size, file) => size + file.size, 0) > 128 * 1024 * 1024)
    return 'Choose up to 100 files with a combined size of 128 MB or less.'
  return ''
}

export function handOffKitFiles(slug: string, files: File[]) {
  const error = validateKitFiles(files)
  if (error) throw new Error(error)
  clearTimeout(expiryTimer)
  pending = { slug, files, expires: Date.now() + 60000 }
  expiryTimer = setTimeout(() => {
    pending = undefined
  }, 60000)
}

export function takeKitFiles(slug: string): File[] {
  if (!pending) return []
  if (pending.expires <= Date.now()) {
    pending = undefined
    clearTimeout(expiryTimer)
    return []
  }
  if (pending.slug !== slug) return []
  const files = pending.files
  pending = undefined
  clearTimeout(expiryTimer)
  return files
}

export function suggestedFileKits(files: Pick<File, 'name' | 'type'>[]): string[] {
  const every = (mime: string, extensions: RegExp) =>
    files.length > 0 &&
    files.every((file) => file.type.toLowerCase().startsWith(mime) || extensions.test(file.name))
  if (every('image/', /\.(png|jpe?g|webp|avif|gif|svg|bmp)$/i))
    return ['photo-editor', 'image-compress', 'image-convert', 'images-to-pdf']
  if (every('application/pdf', /\.pdf$/i))
    return ['pdf-editor', 'pdf-merge', 'pdf-split', 'pdf-compress']
  if (every('audio/', /\.(mp3|wav|ogg|flac|m4a|aac)$/i))
    return ['audio-inspector', 'audio-trimmer', 'audio-waveform']
  if (every('video/', /\.(mp4|mov|webm|mkv|avi)$/i))
    return ['video-inspector', 'video-frames', 'video-trim']
  if (every('text/csv', /\.(csv|tsv)$/i)) return ['csv-studio', 'csv-analyzer', 'csv-cleaner']
  if (every('application/json', /\.json$/i))
    return ['json-studio', 'json-minifier', 'json-sort-keys']
  if (every('application/zip', /\.zip$/i)) return ['zip-tool', 'file-inspector', 'file-hash']
  return ['file-inspector', 'zip-create', 'file-hash']
}
