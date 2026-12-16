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
  if (every('image/heic', /\.(heic|heif)$/i))
    return ['heic-to-jpg', 'image-convert', 'images-to-pdf']
  if (every('image/', /\.(png|jpe?g|webp|avif|gif|svg|bmp)$/i))
    return ['photo-editor', 'image-watermark-remover', 'image-compress', 'ocr-studio', 'images-to-pdf']
  if (every('application/pdf', /\.pdf$/i))
    return ['pdf-editor', 'esign-studio', 'ocr-studio', 'pdf-to-markdown', 'pdf-to-excel', 'pdf-compress']
  if (every('application/vnd.openxmlformats-officedocument.spreadsheetml', /\.xlsx$/i))
    return ['spreadsheet-editor', 'xlsx-to-pdf']
  if (every('application/vnd.openxmlformats-officedocument.wordprocessingml', /\.docx$/i))
    return ['word-editor', 'docx-to-pdf']
  if (
    every(
      'application/vnd.openxmlformats-officedocument.presentationml',
      /\.(pptx|ppt|ppsx|potx|deckcraft)$/i,
    )
  )
    return ['presentation-editor', 'pptx-to-pdf']
  if (every('application/octet-stream', /\.(fig|figcraft|sketch)$/i))
    return ['ui-design-studio', 'file-inspector']
  if (every('audio/', /\.(mp3|wav|ogg|flac|m4a|aac)$/i))
    return ['meeting-studio', 'audio-inspector', 'audio-trimmer', 'audio-waveform']
  if (every('video/', /\.(mp4|mov|webm|mkv|avi)$/i))
    return ['video-inspector', 'video-frames', 'video-trim']
  if (every('text/csv', /\.(csv|tsv)$/i))
    return ['csv-studio', 'spreadsheet-editor', 'xlsx-to-pdf', 'csv-cleaner']
  if (every('application/json', /\.json$/i))
    return ['json-studio', 'json-minifier', 'json-sort-keys']
  if (every('application/zip', /\.zip$/i)) return ['zip-tool', 'file-inspector', 'file-hash']
  return ['file-inspector', 'zip-create', 'file-hash']
}
