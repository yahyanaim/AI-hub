import { recordingMime } from '../media-tools/capture'

export type CaptureOptions = {
  device: string
  system: boolean
  signal: AbortSignal
  samples?: (pcm: Float32Array | null) => void
  message: (message: string) => void
  done: (audio: Blob, seconds: number) => void
}
export type Recording = Awaited<ReturnType<typeof startRecording>>

export async function startRecording(options: CaptureOptions) {
  const { signal, samples, message, done } = options
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder || !window.AudioContext)
    throw new Error(
      'Recording requires a secure browser with microphone support. You can still import a transcript.',
    )
  const streams: MediaStream[] = []
  const context = new AudioContext()
  let recorder: MediaRecorder | undefined
  let worklet: AudioWorkletNode | undefined
  let chunks: Blob[] = []
  let total = 0
  let timer: ReturnType<typeof setInterval> | undefined
  let started = 0,
    elapsed = 0
  let stopping = false
  const seconds = () => elapsed + (started ? (performance.now() - started) / 1000 : 0)
  const cleanup = () => {
    clearInterval(timer)
    signal.removeEventListener('abort', abort)
    for (const stream of streams) for (const track of stream.getTracks()) track.stop()
    worklet?.disconnect()
    if (context.state !== 'closed') void context.close().catch(() => {})
  }
  function abort() {
    stopping = true
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    cleanup()
    chunks = []
  }
  function stop() {
    if (stopping) return
    stopping = true
    elapsed = seconds()
    started = 0
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    for (const stream of streams) for (const track of stream.getTracks()) track.stop()
    worklet?.port.postMessage('stop')
  }
  function accept(stream: MediaStream) {
    if (signal.aborted) {
      for (const track of stream.getTracks()) track.stop()
      signal.throwIfAborted()
    }
    streams.push(stream)
    return stream
  }
  signal.addEventListener('abort', abort, { once: true })
  try {
    signal.throwIfAborted()
    // Start the context during the click. Display capture also needs this user gesture.
    const active = context.resume().catch(() => false)
    const display = options.system
      ? accept(await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true }))
      : null
    if (display && !display.getAudioTracks().length)
      throw new Error(
        'No shared audio. Select a tab with audio sharing enabled or disable system audio.',
      )
    const mic = accept(
      await navigator.mediaDevices.getUserMedia({
        audio: options.device ? { deviceId: { exact: options.device } } : true,
        video: false,
      }),
    )
    if ((await active) === false)
      throw new Error('Audio processing is unavailable. Try importing text instead.')
    signal.throwIfAborted()
    const mix = context.createDynamicsCompressor()
    mix.threshold.value = -3
    const analyser = context.createAnalyser()
    analyser.fftSize = 512
    const output = context.createMediaStreamDestination()
    for (const stream of streams) context.createMediaStreamSource(stream).connect(mix)
    accept(output.stream)
    mix.connect(output)
    mix.connect(analyser)
    if (samples) {
      try {
        await context.audioWorklet.addModule('/kits-assets/meeting/samples.js')
        worklet = new AudioWorkletNode(context, 'meeting-samples', {
          channelCount: 1,
          channelCountMode: 'explicit',
        })
        mix.connect(worklet)
        worklet.connect(context.destination) // processor emits silence
      } catch {
        samples(null)
        message('Live captions are unavailable. Transcribe the recording after stopping.')
      }
    }
    signal.throwIfAborted()
    const type = recordingMime(true, 'auto')
    const media = new MediaRecorder(output.stream, { mimeType: type, audioBitsPerSecond: 48000 })
    recorder = media
    const flushed = new Promise<void>((resolve) => {
      if (!worklet) return resolve()
      worklet.port.onmessage = ({ data }) => {
        if (data === null) resolve()
        else samples?.(data)
      }
    })
    media.ondataavailable = ({ data }) => {
      if (signal.aborted || !data.size) return
      chunks.push(data)
      total += data.size
      if (total >= 48 * 1024 * 1024) {
        message('Recording stopped at the 48 MB limit.')
        stop()
      }
    }
    media.onerror = () => {
      message('The browser interrupted recording. Check the saved audio.')
      stop()
    }
    media.onstop = async () => {
      stop()
      if (worklet) await Promise.race([flushed, new Promise((resolve) => setTimeout(resolve, 500))])
      cleanup()
      if (!signal.aborted) {
        samples?.(null)
        done(new Blob(chunks, { type: media.mimeType || type }), elapsed)
      }
      chunks = []
    }
    mic.getAudioTracks()[0]!.onended = stop
    if (display)
      display.getVideoTracks()[0]!.onended = () =>
        message('Sharing ended. Recording microphone only.')
    media.start(1000)
    worklet?.port.postMessage('resume')
    started = performance.now()
    timer = setInterval(() => {
      if (seconds() >= 3600) {
        message('Recording stopped at the one-hour limit.')
        stop()
      }
    }, 1000)
    return {
      analyser,
      seconds,
      stop,
      mute(muted: boolean) {
        mic.getAudioTracks().forEach((track) => {
          track.enabled = !muted
        })
      },
      pause(paused: boolean) {
        if (stopping) return
        if (paused && media.state === 'recording') {
          elapsed = seconds()
          started = 0
          media.pause()
          worklet?.port.postMessage('pause')
        } else if (!paused && media.state === 'paused') {
          media.resume()
          started = performance.now()
          worklet?.port.postMessage('resume')
        }
      },
    }
  } catch (error) {
    cleanup()
    throw error
  }
}
