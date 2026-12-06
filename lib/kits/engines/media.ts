import type { KitContext, KitInput, KitResult } from '../types'
import { fileResult, num, opt, requireFile, textResult } from '../common'
import { canvas, canvasBlob, ctx } from './image'

export const MEDIA_SLUGS =
  'tone-generator noise-generator metronome audio-inspector audio-trimmer video-frames audio-waveform video-inspector video-thumbnails video-to-gif gif-frames audio-spectrogram extract-audio audio-volume audio-fade video-trim video-crop video-compress video-resize mute-video gif-maker-media audio-speed audio-tempo audio-pitch reverse-audio normalize-audio remove-silence stereo-to-mono audio-converter audio-joiner frequency-sweep binaural-beats dtmf-generator video-rotate video-speed video-converter'.split(
    ' ',
  )
const generators = new Set(
  'tone-generator noise-generator metronome frequency-sweep binaural-beats dtmf-generator'.split(
    ' ',
  ),
)
async function spectrogram(input: KitInput): Promise<KitResult> {
  const file = requireFile(input)
  if (file.size > 16 * 1024 * 1024)
    throw new Error('Use an audio file of 16 MB or less for the spectrogram.')
  const audio = new AudioContext()
  let buffer: AudioBuffer
  try {
    buffer = await audio.decodeAudioData(await file.arrayBuffer())
  } finally {
    await audio.close()
  }
  const samples = buffer.getChannelData(0),
    fftSize = 1024,
    width = 640,
    height = fftSize / 2,
    c = canvas(width, height + 38),
    context = ctx(c),
    pixels = context.createImageData(width, height)
  const real = new Float64Array(fftSize),
    imaginary = new Float64Array(fftSize),
    start = Math.min(samples.length, Math.floor(num(input, 'start') * buffer.sampleRate)),
    length = Math.min(
      samples.length - start,
      Math.floor(num(input, 'duration', 10) * buffer.sampleRate),
    )
  if (length < 1) throw new Error('Choose a start time inside the audio file.')
  for (let x = 0; x < width; x++) {
    const offset = start + Math.floor((x / width) * Math.max(0, length - fftSize))
    for (let n = 0; n < fftSize; n++) {
      real[n] =
        (samples[offset + n] || 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * n) / (fftSize - 1)))
      imaginary[n] = 0
    }
    for (let n = 1, j = 0; n < fftSize; n++) {
      let bit = fftSize >> 1
      for (; j & bit; bit >>= 1) j ^= bit
      j ^= bit
      if (n < j) {
        ;[real[n], real[j]] = [real[j]!, real[n]!]
        ;[imaginary[n], imaginary[j]] = [imaginary[j]!, imaginary[n]!]
      }
    }
    for (let size = 2; size <= fftSize; size <<= 1) {
      const angle = (-2 * Math.PI) / size
      for (let offset = 0; offset < fftSize; offset += size)
        for (let k = 0; k < size / 2; k++) {
          const a = offset + k,
            b = a + size / 2,
            cosine = Math.cos(angle * k),
            sine = Math.sin(angle * k),
            r = real[b]! * cosine - imaginary[b]! * sine,
            im = real[b]! * sine + imaginary[b]! * cosine
          real[b] = real[a]! - r
          imaginary[b] = imaginary[a]! - im
          real[a] = real[a]! + r
          imaginary[a] = imaginary[a]! + im
        }
    }
    for (let y = 0; y < height; y++) {
      const magnitude = Math.hypot(real[y]!, imaginary[y]!) / fftSize,
        strength = Math.max(0, Math.min(1, (20 * Math.log10(magnitude + 1e-8) + 100) / 100)),
        at = ((height - 1 - y) * width + x) * 4
      pixels.data[at] = 15 + strength * 240
      pixels.data[at + 1] = 23 + strength ** 2 * 155
      pixels.data[at + 2] = 42 * (1 - strength)
      pixels.data[at + 3] = 255
    }
  }
  context.putImageData(pixels, 0, 0)
  context.fillStyle = '#f8fafc'
  context.fillRect(0, height, width, 38)
  context.fillStyle = '#172033'
  context.font = '12px sans-serif'
  context.fillText(
    `Time: ${num(input, 'start')}–${(num(input, 'start') + length / buffer.sampleRate).toFixed(2)} s · Frequency: 0–${buffer.sampleRate / 2} Hz (bottom to top)`,
    10,
    height + 24,
  )
  return { files: [{ name: 'spectrogram.png', blob: await canvasBlob(c) }], preview: 'image' }
}
function generateAudio(slug: string, input: KitInput): KitResult {
  const rate = 44100,
    seconds = Math.min(120, Math.max(0.1, num(input, 'duration', 10))),
    frames = Math.floor(rate * seconds),
    channels = slug === 'binaural-beats' ? 2 : 1
  const buffer = new ArrayBuffer(44 + frames * channels * 2),
    view = new DataView(buffer)
  const write = (at: number, text: string) =>
    Array.from(text, (c, n) => view.setUint8(at + n, c.charCodeAt(0)))
  write(0, 'RIFF')
  view.setUint32(4, buffer.byteLength - 8, true)
  write(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channels, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * channels * 2, true)
  view.setUint16(32, channels * 2, true)
  view.setUint16(34, 16, true)
  write(36, 'data')
  view.setUint32(40, buffer.byteLength - 44, true)
  const frequency = num(input, 'frequency', 440),
    end = num(input, 'endFrequency', 880),
    bpm = num(input, 'bpm', 120),
    digits = input.text.replace(/[^0-9*#ABCD]/g, '') || '1234567890',
    grid = ['123A', '456B', '789C', '*0#D'],
    low = [697, 770, 852, 941],
    high = [1209, 1336, 1477, 1633]
  let brown = 0
  const pink = new Float64Array(7)
  for (let n = 0; n < frames; n++)
    for (let channel = 0; channel < channels; channel++) {
      const t = n / rate
      let v = 0
      if (slug === 'noise-generator') {
        const white = Math.random() * 2 - 1
        brown = (brown + 0.02 * white) / 1.02
        pink[0] = 0.99886 * pink[0]! + white * 0.0555179
        pink[1] = 0.99332 * pink[1]! + white * 0.0750759
        pink[2] = 0.969 * pink[2]! + white * 0.153852
        pink[3] = 0.8665 * pink[3]! + white * 0.3104856
        pink[4] = 0.55 * pink[4]! + white * 0.5329522
        pink[5] = -0.7616 * pink[5]! - white * 0.016898
        const pinkSample = pink.reduce((a, b) => a + b, 0) + white * 0.5362
        pink[6] = white * 0.115926
        v =
          opt(input, 'noise') === 'brown'
            ? brown * 3
            : opt(input, 'noise') === 'pink'
              ? pinkSample * 0.11
              : white * 0.25
      } else if (slug === 'metronome') {
        const phase = t % (60 / Math.max(20, bpm))
        v = phase < 0.04 ? Math.sin(2 * Math.PI * 1200 * t) * (1 - phase / 0.04) : 0
      } else if (slug === 'frequency-sweep')
        v =
          Math.sin(2 * Math.PI * (frequency * t + ((end - frequency) * t * t) / (2 * seconds))) *
          0.3
      else if (slug === 'dtmf-generator') {
        const index = Math.min(digits.length - 1, Math.floor((t / seconds) * digits.length)),
          digit = digits[index]!,
          row = grid.findIndex((r) => r.includes(digit)),
          col = grid[row]!.indexOf(digit)
        if (((t / seconds) * digits.length) % 1 < 0.8)
          v = (Math.sin(2 * Math.PI * low[row]! * t) + Math.sin(2 * Math.PI * high[col]! * t)) * 0.2
      } else
        v = Math.sin(2 * Math.PI * (frequency + (channel === 1 ? Math.min(40, end) : 0)) * t) * 0.3
      const fade = Math.min(1, n / 200, (frames - n) / 200)
      view.setInt16(
        44 + (n * channels + channel) * 2,
        Math.max(-32767, Math.min(32767, v * fade * 32767)),
        true,
      )
    }
  return fileResult(slug + '.wav', buffer, 'audio/wav', 'audio')
}
type MediaEngine = Pick<
  import('@ffmpeg/ffmpeg').FFmpeg,
  'on' | 'load' | 'terminate' | 'writeFile' | 'readFile' | 'exec' | 'listDir'
>
export async function runMedia(
  slug: string,
  input: KitInput,
  context: KitContext = {},
  createEngine?: () => Promise<MediaEngine>,
): Promise<KitResult> {
  if (generators.has(slug)) return generateAudio(slug, input)
  if (slug === 'audio-spectrogram') return spectrogram(input)
  requireFile(input)
  context.progress?.('Loading the local media engine (about 32 MB on first use)…')
  const ffmpeg = createEngine ? await createEngine() : new (await import('@ffmpeg/ffmpeg')).FFmpeg()
  let lastLog = ''
  const logs: string[] = []
  ffmpeg.on('log', ({ message }) => {
    lastLog = message
    if (logs.length < 500) logs.push(message)
  })
  ffmpeg.on('progress', ({ progress }) =>
    context.progress?.(
      `Processing media… ${Math.min(99, Math.max(0, Math.round(progress * 100)))}%`,
    ),
  )
  const abort = () => ffmpeg.terminate()
  context.signal?.addEventListener('abort', abort, { once: true })
  try {
    const asset = (name: string) =>
      new URL('/kits-assets/ffmpeg/' + name, window.location.href).href
    await ffmpeg.load({
      coreURL: asset('ffmpeg-core.js'),
      wasmURL: asset('ffmpeg-core.wasm'),
      classWorkerURL: asset('worker.js'),
    })
    if (context.signal?.aborted) throw new Error('Processing cancelled.')
    const inputs: string[] = []
    for (let n = 0; n < input.files.length; n++) {
      const name = `input-${n}.${
        input.files[n]!.name.split('.')
          .pop()
          ?.replace(/[^a-z0-9]/gi, '') || 'bin'
      }`
      inputs.push(name)
      await ffmpeg.writeFile(name, new Uint8Array(await input.files[n]!.arrayBuffer()))
    }
    const source = inputs[0]!,
      start = String(num(input, 'start')),
      duration = String(num(input, 'duration', 10)),
      speed = num(input, 'speed', 1),
      width = Math.round(num(input, 'width', 1280) / 2) * 2,
      height = Math.round(num(input, 'height', 720) / 2) * 2
    const audio =
      slug.startsWith('audio-') ||
      [
        'extract-audio',
        'reverse-audio',
        'normalize-audio',
        'remove-silence',
        'stereo-to-mono',
      ].includes(slug)
    let ext = audio ? 'wav' : opt(input, 'format', 'mp4'),
      args = ['-i', source]
    switch (slug) {
      case 'audio-inspector':
      case 'video-inspector': {
        // The pinned single-thread core includes ffmpeg but not a complete
        // ffprobe executable. A zero-duration decode still exposes its demuxed
        // stream metadata without transcoding the whole file.
        await ffmpeg.exec(['-hide_banner', '-i', source, '-t', '0', '-f', 'null', '-'], 30000)
        const header = logs.join('\n'),
          time = /Duration:\s*(\d+):(\d+):([\d.]+)/.exec(header)
        const sourceInfo = header.split(/Stream mapping:|Output #0:/)[0] || ''
        const streams = sourceInfo.split('\n').filter((line) => /Stream #.*(?:Audio|Video):/.test(line))
        if (!streams.length) throw new Error('No readable audio or video streams were found.')
        return textResult({
          file: input.files[0]!.name,
          bytes: input.files[0]!.size,
          durationSeconds: time
            ? Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3])
            : null,
          streams: streams.map((description) => ({
            description: description.trim(),
            ...(description.includes('Video:')
              ? {
                  dimensions: /\b(\d{2,5})x(\d{2,5})\b/.exec(description)?.[0],
                  framesPerSecond: /([\d.]+) fps/.exec(description)?.[1],
                }
              : { sampleRateHz: /([\d]+) Hz/.exec(description)?.[1] }),
          })),
        })
      }
      case 'audio-trimmer':
        args = ['-ss', start, '-i', source, '-t', duration, '-vn']
        break
      case 'audio-converter':
      case 'extract-audio':
        args.push('-vn', '-acodec', 'pcm_s16le')
        break
      case 'audio-volume':
        args.push('-af', `volume=${num(input, 'volume', 100) / 100}`)
        break
      case 'audio-fade':
        args.push(
          '-af',
          `afade=t=in:st=0:d=1,afade=t=out:st=${Math.max(0, num(input, 'duration', 10) - 1)}:d=1`,
          '-t',
          duration,
        )
        break
      case 'audio-speed':
      case 'audio-tempo': {
        if (speed < 0.5 || speed > 2) throw new Error('Tempo must be between 0.5 and 2.')
        args.push('-af', `atempo=${speed}`)
        break
      }
      case 'audio-pitch':
        args.push(
          '-af',
          `aresample=44100,asetrate=44100*${speed},aresample=44100,atempo=${1 / speed}`,
        )
        break
      case 'reverse-audio':
        args.push('-af', 'areverse')
        break
      case 'normalize-audio':
        args.push('-af', 'loudnorm=I=-16:TP=-1.5:LRA=11')
        break
      case 'remove-silence':
        args.push(
          '-af',
          'silenceremove=start_periods=1:start_duration=0.2:start_threshold=-45dB:stop_periods=-1:stop_duration=0.5:stop_threshold=-45dB',
        )
        break
      case 'stereo-to-mono':
        args.push('-ac', '1')
        break
      case 'audio-joiner':
        if (inputs.length < 2) throw new Error('Choose at least two audio files.')
        args = inputs.flatMap((name) => ['-i', name])
        args.push(
          '-filter_complex',
          `${inputs.map((_, n) => `[${n}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo[a${n}];`).join('')}${inputs.map((_, n) => `[a${n}]`).join('')}concat=n=${inputs.length}:v=0:a=1[out]`,
          '-map',
          '[out]',
        )
        break
      case 'audio-waveform':
        ext = 'png'
        args.push('-filter_complex', 'showwavespic=s=1600x500:colors=0xff6b00', '-frames:v', '1')
        break
      case 'video-trim':
        args = ['-ss', start, '-i', source, '-t', duration]
        break
      case 'video-crop':
        args.push('-vf', `crop=${width}:${height}:${num(input, 'x')}:${num(input, 'y')}`)
        break
      case 'video-resize':
        args.push(
          '-vf',
          `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`,
        )
        break
      case 'video-compress':
        args.push(
          '-vf',
          `scale='min(${width},iw)':-2`,
          '-crf',
          String(num(input, 'quality', 28)),
          '-preset',
          'ultrafast',
        )
        break
      case 'mute-video':
        args.push('-an', '-c:v', 'copy')
        break
      case 'video-rotate':
        args.push(
          '-vf',
          opt(input, 'rotation') === 'flip-horizontal'
            ? 'hflip'
            : opt(input, 'rotation') === 'flip-vertical'
              ? 'vflip'
              : opt(input, 'rotation') === '180'
                ? 'hflip,vflip'
                : opt(input, 'rotation') === '270'
                  ? 'transpose=2'
                  : 'transpose=1',
        )
        break
      case 'video-speed':
        args.push('-vf', `setpts=PTS/${speed}`, '-an')
        break
      case 'video-converter':
        break
      case 'video-to-gif':
        ext = 'gif'
        args = [
          '-ss',
          start,
          '-i',
          source,
          '-t',
          duration,
          '-vf',
          `fps=10,scale=${Math.min(640, width)}:-1:flags=lanczos`,
        ]
        break
      case 'video-frames':
      case 'video-thumbnails':
      case 'gif-frames': {
        const count = Math.min(100, Math.max(1, num(input, 'frames', 8))),
          filter =
            slug === 'video-thumbnails'
              ? `fps=${count}/${duration},scale=240:-1,tile=${Math.min(4, count)}x${Math.ceil(count / 4)}`
              : `fps=${count}/${duration}`
        args = [
          '-ss',
          start,
          '-i',
          source,
          '-t',
          duration,
          '-vf',
          filter,
          '-frames:v',
          String(slug === 'video-thumbnails' ? 1 : count),
        ]
        const exit = await ffmpeg.exec([...args, 'frame-%03d.png'], 180000)
        if (exit !== 0) throw new Error('Frames could not be extracted. Try a shorter time range.')
        const entries = (await ffmpeg.listDir('/')).filter(
          (f) => !f.isDir && /^frame-.*\.png$/.test(f.name),
        )
        const files = []
        for (const f of entries)
          files.push({
            name: f.name,
            blob: new Blob([(await ffmpeg.readFile(f.name)) as Uint8Array], { type: 'image/png' }),
          })
        if (!files.length) throw new Error('No frames were produced. Check the start time.')
        return { files, preview: 'image' }
      }
      case 'gif-maker-media': {
        ext = 'gif'
        const names = inputs.map((name) => `file '${name}'\nduration 0.2`).join('\n')
        await ffmpeg.writeFile('frames.txt', new TextEncoder().encode(names))
        args = [
          '-f',
          'concat',
          '-safe',
          '0',
          '-i',
          'frames.txt',
          '-vf',
          `scale=${Math.min(640, width)}:-1`,
          '-loop',
          '0',
        ]
        break
      }
      default:
        throw new Error(`Unknown media operation: ${slug}`)
    }
    const output = 'output.' + ext,
      exit = await ffmpeg.exec(['-y', ...args, output], 180000)
    if (exit !== 0)
      throw new Error(
        `The media conversion failed. Try a supported file and smaller dimensions. ${lastLog.slice(0, 180)}`,
      )
    const bytes = (await ffmpeg.readFile(output)) as Uint8Array
    return fileResult(
      output,
      bytes,
      ext === 'png'
        ? 'image/png'
        : ext === 'gif'
          ? 'image/gif'
          : ext === 'wav'
            ? 'audio/wav'
            : 'video/' + ext,
      ext === 'png' || ext === 'gif' ? 'image' : ext === 'wav' ? 'audio' : 'video',
    )
  } finally {
    context.signal?.removeEventListener('abort', abort)
    ffmpeg.terminate()
  }
}
