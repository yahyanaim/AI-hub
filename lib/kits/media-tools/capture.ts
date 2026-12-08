export type CaptureSource = {
  stream: MediaStream
  videoTrack?: MediaStreamTrack
  systemAudioAvailable: boolean
  release: () => Promise<void>
}
export async function screenCapture(
  systemAudio: boolean,
  microphone: boolean,
  devices: Pick<MediaDevices, 'getDisplayMedia' | 'getUserMedia'> = navigator.mediaDevices,
  signal?: AbortSignal,
): Promise<CaptureSource> {
  const sources: MediaStream[] = []
  let context: AudioContext | undefined
  let closing: Promise<void> | undefined
  const check = () => {
    if (signal?.aborted) throw new DOMException('Capture cancelled.', 'AbortError')
  }
  const accept = (stream: MediaStream) => {
    if (signal?.aborted) {
      stream.getTracks().forEach((track) => track.stop())
      check()
    }
    sources.push(stream)
    return stream
  }
  const release = async () => {
    signal?.removeEventListener('abort', abort)
    const tracks = new Set(sources.flatMap((source) => source.getTracks()))
    tracks.forEach((track) => track.stop())
    if (context && context.state !== 'closed') {
      closing ??= context.close()
      await closing
    }
  }
  const abort = () => {
    void release().catch(() => {})
  }
  signal?.addEventListener('abort', abort, { once: true })
  try {
    check()
    const display = accept(await devices.getDisplayMedia({ video: true, audio: systemAudio }))
    let mic: MediaStream | undefined
    if (microphone) {
      mic = accept(await devices.getUserMedia({ audio: true, video: false }))
    }
    const audioSources = sources.filter((source) => source.getAudioTracks().length)
    let audio: MediaStreamTrack[] = []
    if (audioSources.length > 1) {
      context = new AudioContext()
      const destination = context.createMediaStreamDestination(),
        limiter = context.createDynamicsCompressor()
      limiter.threshold.value = -3
      limiter.ratio.value = 20
      limiter.connect(destination)
      for (const source of audioSources)
        context.createMediaStreamSource(new MediaStream(source.getAudioTracks())).connect(limiter)
      accept(destination.stream)
      await context.resume()
      check()
      audio = destination.stream.getAudioTracks()
    } else audio = audioSources[0]?.getAudioTracks() || []
    const stream = new MediaStream([...display.getVideoTracks(), ...audio])
    sources.push(stream)
    return {
      stream,
      videoTrack: display.getVideoTracks()[0],
      systemAudioAvailable: display.getAudioTracks().length > 0,
      release,
    }
  } catch (error) {
    await release()
    throw error
  }
}
export function recordingMime(
  audio: boolean,
  format: string,
  supported: (mime: string) => boolean = MediaRecorder.isTypeSupported.bind(MediaRecorder),
): string {
  const choices = audio
    ? format === 'webm'
      ? ['audio/webm;codecs=opus', 'audio/webm']
      : format === 'm4a'
        ? ['audio/mp4']
        : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
    : format === 'mp4'
      ? ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4']
      : format === 'webm'
        ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
        : ['video/webm;codecs=vp9,opus', 'video/mp4', 'video/webm']
  const mime = choices.find(supported)
  if (!mime)
    throw new Error('This recording format is unavailable in this browser. Choose Browser default.')
  return mime
}
