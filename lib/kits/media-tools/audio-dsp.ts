export function encodePcmWav(channels: readonly Float32Array[], sampleRate: number): Uint8Array {
  if (
    !channels.length ||
    channels.length > 8 ||
    !Number.isSafeInteger(sampleRate) ||
    sampleRate < 8000 ||
    sampleRate > 192000
  )
    throw new Error('Use 1–8 audio channels and a supported sample rate.')
  const frames = channels[0]!.length
  if (
    !frames ||
    channels.some((channel) => channel.length !== frames) ||
    frames * channels.length * 2 + 44 > 128 * 1024 * 1024
  )
    throw new Error('Use matching audio channels and an output below 128 MB.')
  const bytes = new Uint8Array(44 + frames * channels.length * 2),
    view = new DataView(bytes.buffer)
  const ascii = (offset: number, text: string) =>
    Array.from(text).forEach((character, index) =>
      view.setUint8(offset + index, character.charCodeAt(0)),
    )
  ascii(0, 'RIFF')
  view.setUint32(4, bytes.length - 8, true)
  ascii(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channels.length, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * channels.length * 2, true)
  view.setUint16(32, channels.length * 2, true)
  view.setUint16(34, 16, true)
  ascii(36, 'data')
  view.setUint32(40, bytes.length - 44, true)
  for (let frame = 0; frame < frames; frame++)
    for (let channel = 0; channel < channels.length; channel++) {
      const value = channels[channel]![frame]!
      if (!Number.isFinite(value)) throw new Error('Audio contains a non-finite sample.')
      const sample = Math.max(-1, Math.min(1, value))
      view.setInt16(
        44 + (frame * channels.length + channel) * 2,
        Math.round(sample * (sample < 0 ? 32768 : 32767)),
        true,
      )
    }
  return bytes
}

/** YIN difference estimate. Decimation limits work for high-rate files. */
export function dominantPitch(samples: Float32Array, sampleRate: number): number | null {
  if (!Number.isFinite(sampleRate) || sampleRate < 8000)
    throw new Error('Use a valid audio sample rate.')
  const stride = Math.max(1, Math.floor(sampleRate / 11025)),
    rate = sampleRate / stride
  const length = Math.min(4096, Math.floor(samples.length / stride))
  if (length < 256) return null
  const signal = new Float64Array(length)
  let mean = 0
  for (let index = 0; index < length; index++) mean += samples[index * stride] || 0
  mean /= length
  let power = 0
  for (let index = 0; index < length; index++) {
    signal[index] = (samples[index * stride] || 0) - mean
    power += signal[index]! ** 2
  }
  if (Math.sqrt(power / length) < 0.002) return null
  const minLag = Math.max(2, Math.floor(rate / 2000)),
    maxLag = Math.min(Math.floor(length / 2), Math.ceil(rate / 40))
  const difference = new Float64Array(maxLag + 1)
  let cumulative = 0
  difference[0] = 1
  for (let lag = 1; lag <= maxLag; lag++) {
    let sum = 0
    for (let index = 0; index < length - maxLag; index++)
      sum += (signal[index]! - signal[index + lag]!) ** 2
    cumulative += sum
    difference[lag] = cumulative ? (sum * lag) / cumulative : 1
  }
  let lag = minLag
  for (; lag < maxLag; lag++)
    if (difference[lag]! < 0.15) {
      while (lag + 1 <= maxLag && difference[lag + 1]! < difference[lag]!) lag++
      break
    }
  if (lag >= maxLag || difference[lag]! > 0.3) return null
  const left = difference[lag - 1]!,
    center = difference[lag]!,
    right = difference[lag + 1] ?? center
  const denominator = left - 2 * center + right
  const refined =
    lag + (denominator ? Math.max(-0.5, Math.min(0.5, (left - right) / (2 * denominator))) : 0)
  return rate / refined
}

export function oscillatorSample(waveform: string, phase: number): number {
  const cycle = ((phase % 1) + 1) % 1
  if (waveform === 'sine') return Math.sin(2 * Math.PI * cycle)
  if (waveform === 'square') return cycle < 0.5 ? 1 : -1
  if (waveform === 'sawtooth') return cycle * 2 - 1
  if (waveform === 'triangle') return 1 - 4 * Math.abs(cycle - 0.5)
  throw new Error('Choose sine, square, sawtooth or triangle.')
}

export function audioDuration(logs: string): number | null {
  const match = /Duration:\s*(\d+):(\d+):([\d.]+)/.exec(logs)
  return match ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) : null
}

export async function recordingToWav(blob: Blob): Promise<Blob> {
  const context = new AudioContext()
  try {
    const audio = await context.decodeAudioData(await blob.arrayBuffer())
    return new Blob(
      [
        encodePcmWav(
          Array.from({ length: audio.numberOfChannels }, (_, index) => audio.getChannelData(index)),
          audio.sampleRate,
        ),
      ],
      { type: 'audio/wav' },
    )
  } finally {
    await context.close()
  }
}
