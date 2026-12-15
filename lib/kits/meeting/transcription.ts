import type { Segment } from './model'

export type Language = 'english' | 'french' | 'arabic'
export type Model = 'tiny' | 'base'
const base = '/kits-assets/meeting/'

export class Transcriber {
  private worker = new Worker(base + 'whisper.js?v=2', { type: 'module' })
  private pending: Float32Array[] = []
  private offset = 0
  private ready = false
  private ended = false
  private closed = false
  private file?: Float32Array
  private cursor = 0
  private timeout?: ReturnType<typeof setTimeout>
  constructor(
    private language: Language,
    private progress: (message: string) => void,
    private append: (lines: Segment[]) => void,
    private finish: (error?: string) => void,
    model: Model = 'tiny',
  ) {
    this.progress('Loading Whisper on this device…')
    this.worker.onerror = () =>
      this.close('Local transcription is unavailable. Import a transcript instead.')
    this.worker.onmessage = ({ data }) => {
      if (this.closed) return
      if (data.type === 'error') {
        this.close(
          data.loading
            ? 'Could not load Whisper. Check your connection and available memory.'
            : 'Transcription failed. Try a shorter clip or import text.',
        )
        return
      }
      if (data.type === 'loading') {
        this.progress('Loading Whisper ' + data.part + ' · ' + data.percent + '%')
        this.watch()
        return
      }
      if (data.type === 'result') this.append(data.segments)
      this.ready = true
      clearTimeout(this.timeout)
      this.next()
    }
    this.worker.postMessage({ type: 'init', model })
    this.watch()
  }
  private watch() {
    clearTimeout(this.timeout)
    this.timeout = setTimeout(
      () => this.close('Transcription timed out. Try a shorter clip or import text.'),
      180000,
    )
  }
  private next() {
    if (this.closed || !this.ready) return
    if (this.file && this.cursor < this.file.length) {
      const chunk = this.file.slice(this.cursor, this.cursor + 16000 * 24)
      this.cursor += chunk.length
      this.pending.push(chunk)
    }
    const pcm = this.pending.shift()
    if (!pcm) {
      if (this.ended) this.close()
      else this.progress('Listening for speech…')
      return
    }
    this.ready = false
    this.progress(
      this.file
        ? 'Transcribing · ' + Math.floor(((this.offset * 16000) / this.file.length) * 100) + '%'
        : 'Transcribing on this device…',
    )
    const offset = this.offset
    this.offset += pcm.length / 16000
    this.worker.postMessage({ pcm, offset, language: this.language }, [pcm.buffer])
    this.watch()
  }
  samples = (pcm: Float32Array | null) => {
    if (this.closed) return
    if (pcm === null) this.ended = true
    else if (this.pending.length >= 10) {
      this.close(
        'Live transcription could not keep up. Recording continues. Transcribe the saved audio afterwards.',
      )
      return
    } else this.pending.push(pcm)
    this.next()
  }
  fromFile(pcm: Float32Array) {
    this.file = pcm
    this.ended = true
    this.next()
  }
  close(error?: string) {
    if (this.closed) return
    this.closed = true
    this.worker.terminate()
    clearTimeout(this.timeout)
    this.file = undefined
    this.pending = []
    this.finish(error)
  }
}

export async function decodeAudio(blob: Blob, signal: AbortSignal) {
  if (blob.size > 48 * 1024 * 1024) throw new Error('Choose a recording under 48 MB.')
  const audio = new Audio()
  const url = URL.createObjectURL(blob)
  try {
    await new Promise<void>((resolve, reject) => {
      const fail = () =>
        reject(new Error('Cannot read this recording. Try a WAV, MP3 or supported audio file.'))
      const timeout = setTimeout(fail, 15000)
      audio.onloadedmetadata = () => {
        clearTimeout(timeout)
        resolve()
      }
      audio.onerror = () => {
        clearTimeout(timeout)
        fail()
      }
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timeout)
          fail()
        },
        { once: true },
      )
      audio.preload = 'metadata'
      audio.src = url
    })
    if (Number.isFinite(audio.duration) && audio.duration > 3600)
      throw new Error('Split recordings longer than one hour before importing.')
    if (!Number.isFinite(audio.duration) && blob.size > 24 * 1024 * 1024)
      throw new Error('Unknown duration. Split the recording into smaller clips.')
    signal.throwIfAborted()
    const buffer = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(
      await blob.arrayBuffer(),
    )
    signal.throwIfAborted()
    if (!buffer.length || buffer.duration > 3600) throw new Error('Choose up to one hour of audio.')
    const pcm = buffer.getChannelData(0)
    if (buffer.numberOfChannels > 1) {
      const other = buffer.getChannelData(1)
      for (let i = 0; i < pcm.length; i++) pcm[i] = (pcm[i]! + other[i]!) / 2
    }
    return pcm
  } finally {
    audio.removeAttribute('src')
    URL.revokeObjectURL(url)
  }
}
