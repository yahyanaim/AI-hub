import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { runMedia } from '../lib/kits/engines/media'
import {
  encodePcmWav,
  dominantPitch,
  oscillatorSample,
  audioDuration,
} from '../lib/kits/media-tools/audio-dsp'
import { recordingMime, screenCapture } from '../lib/kits/media-tools/capture'
import { runCalculator } from '../lib/kits/engines/calculator'
import { runDesign } from '../lib/kits/engines/design'
import { inspectFont } from '../lib/kits/font-inspection'
import { minify } from 'csso'
import type { KitInput } from '../lib/kits/types'
let checks = 0
async function check(label: string, run: () => unknown) {
  await run()
  checks++
  console.log(`ok    ${label}`)
}
const input = (options: Record<string, string> = {}, files: File[] = []): KitInput => ({
  text: '',
  secondary: '',
  options,
  files,
})
function pcm(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let channels = 0,
    rate = 0,
    bits = 0,
    offset = 0,
    size = 0
  for (let at = 12; at + 8 <= bytes.length; ) {
    const tag = String.fromCharCode(...bytes.subarray(at, at + 4)),
      length = view.getUint32(at + 4, true)
    if (tag === 'fmt ') {
      channels = view.getUint16(at + 10, true)
      rate = view.getUint32(at + 12, true)
      bits = view.getUint16(at + 22, true)
    }
    if (tag === 'data') {
      offset = at + 8
      size = length
      break
    }
    at += 8 + length + (length % 2)
  }
  assert.equal(bits, 16)
  assert.ok(channels && rate && offset)
  const data = Array.from({ length: channels }, () => new Float32Array(size / (2 * channels)))
  for (let index = 0; index < data[0]!.length; index++)
    for (let channel = 0; channel < channels; channel++)
      data[channel]![index] = view.getInt16(offset + (index * channels + channel) * 2, true) / 32768
  return {
    channels,
    rate,
    data,
    duration: data[0]!.length / rate,
    peak: Math.max(
      ...data.map((channel) => channel.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0)),
    ),
  }
}
const tone = (frequency = 440, seconds = 1, volume = 0.2, rate = 44100) =>
  Float32Array.from(
    { length: Math.round(seconds * rate) },
    (_, index) => Math.sin((2 * Math.PI * frequency * index) / rate) * volume,
  )
const wavFile = (channels: Float32Array[]) =>
  new File([encodePcmWav(channels, 44100)], 'fixture.wav', { type: 'audio/wav' })
const near = (actual: number, expected: number, tolerance = 0.02) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`)
async function main() {
  await check(
    'pitch detection identifies fundamentals across sample rates and rejects silence/DC',
    () => {
      for (const rate of [8000, 44100, 48000])
        for (const frequency of [110, 440, 880])
          near(dominantPitch(tone(frequency, 0.5, 0.2, rate), rate)!, frequency, frequency * 0.01)
      assert.equal(dominantPitch(new Float32Array(4096), 44100), null)
      assert.equal(dominantPitch(new Float32Array(4096).fill(0.3), 44100), null)
    },
  )
  await check('PCM WAV keeps stereo channel order, sample rate and clipping bounds', () => {
    const result = pcm(
      encodePcmWav(
        [new Float32Array([-2, -0.5, 0, 2]), new Float32Array([0.25, 0, 0.5, 0.75])],
        48000,
      ),
    )
    assert.equal(result.channels, 2)
    assert.equal(result.rate, 48000)
    near(result.data[0]![0]!, -1, 0.0001)
    near(result.data[1]![0]!, 0.25, 0.0001)
    assert.throws(() => encodePcmWav([new Float32Array([NaN])], 44100), /finite/)
  })
  await check(
    'waveforms are periodic and distinct; generator exports their true fundamental',
    async () => {
      const signatures = new Set<string>()
      for (const waveform of ['sine', 'square', 'sawtooth', 'triangle']) {
        near(oscillatorSample(waveform, 0.123), oscillatorSample(waveform, 2.123), 1e-8)
        const result = pcm(
          new Uint8Array(
            await (
              await runMedia(
                'tone-generator',
                input({ waveform, frequency: '440', duration: '0.5' }),
              )
            ).files![0]!.blob.arrayBuffer(),
          ),
        )
        near(dominantPitch(result.data[0]!, result.rate)!, 440, 5)
        signatures.add(Array.from(result.data[0]!.slice(500, 520)).join(','))
      }
      assert.equal(signatures.size, 4)
    },
  )
  await check(
    'metronome accents and custom time signatures change the actual click samples',
    async () => {
      const render = async (options: Record<string, string>) =>
        pcm(
          new Uint8Array(
            await (
              await runMedia('metronome', input({ duration: '1.2', bpm: '120', ...options }))
            ).files![0]!.blob.arrayBuffer(),
          ),
        )
      const a = await render({ beatsPerBar: '3', accentPattern: '1,0,0.5' })
      const energy = (data: Float32Array, from: number, to: number) =>
        data
          .slice(Math.floor(from * 44100), Math.floor(to * 44100))
          .reduce((sum, value) => sum + value * value, 0)
      assert.equal(energy(a.data[0]!, 0.51, 0.53), 0)
      assert.ok(energy(a.data[0]!, 1.01, 1.03) > 0)
      const b = await render({ beatUnit: '8' })
      assert.ok(energy(b.data[0]!, 0.26, 0.28) > 0)
    },
  )
  await check(
    'duration headers parse exactly and recorder format selection respects capability support',
    () => {
      near(audioDuration('Duration: 01:02:03.50, start: 0')!, 3723.5)
      assert.equal(audioDuration('Duration: N/A'), null)
      assert.equal(
        recordingMime(true, 'wav', (mime) => mime === 'audio/mp4'),
        'audio/mp4',
      )
      assert.throws(() => recordingMime(true, 'webm', () => false), /unavailable/)
    },
  )
  const originalStream = globalThis.MediaStream,
    originalContext = globalThis.AudioContext
  await check(
    'screen capture mixes mic/system audio and releases all tracks without real device access',
    async () => {
      const track = (kind: string) => ({
        kind,
        stopped: false,
        stop() {
          this.stopped = true
        },
      })
      const video = track('video'),
        system = track('audio'),
        mic = track('audio'),
        mixed = track('audio')
      let connected = 0,
        closed = false
      class Stream {
        constructor(public tracks: any[]) {}
        getTracks() {
          return this.tracks
        }
        getAudioTracks() {
          return this.tracks.filter((track) => track.kind === 'audio')
        }
        getVideoTracks() {
          return this.tracks.filter((track) => track.kind === 'video')
        }
      }
      class Context {
        state = 'running'
        createMediaStreamDestination() {
          return { stream: new Stream([mixed]) }
        }
        createDynamicsCompressor() {
          return { threshold: { value: 0 }, ratio: { value: 0 }, connect() {} }
        }
        createMediaStreamSource() {
          return {
            connect() {
              connected++
            },
          }
        }
        async resume() {}
        async close() {
          closed = true
          this.state = 'closed'
        }
      }
      Object.assign(globalThis, { MediaStream: Stream, AudioContext: Context })
      const source = await screenCapture(true, true, {
        getDisplayMedia: async () => new Stream([video, system]) as any,
        getUserMedia: async () => new Stream([mic]) as any,
      })
      assert.equal(connected, 2)
      assert.equal(source.stream.getVideoTracks().length, 1)
      assert.equal(source.stream.getAudioTracks()[0], mixed)
      await source.release()
      assert.ok([video, system, mic, mixed].every((track) => track.stopped))
      assert.ok(closed)
    },
  )
  await check(
    'cancelling screen capture releases display sharing while microphone permission is pending',
    async () => {
      let resolveMic!: (value: MediaStream) => void
      const displayTrack = {
          stopped: false,
          stop() {
            this.stopped = true
          },
        },
        micTrack = {
          stopped: false,
          stop() {
            this.stopped = true
          },
        }
      const pendingMic = new Promise<MediaStream>((resolve) => {
          resolveMic = resolve
        }),
        controller = new AbortController()
      const devices = {
        getDisplayMedia: async () =>
          ({ getTracks: () => [displayTrack] }) as unknown as MediaStream,
        getUserMedia: () => pendingMic,
      }
      const capture = screenCapture(true, true, devices, controller.signal)
      const rejected = assert.rejects(capture, { name: 'AbortError' })
      await Promise.resolve()
      await Promise.resolve()
      controller.abort()
      await Promise.resolve()
      assert.equal(displayTrack.stopped, true)
      resolveMic({ getTracks: () => [micTrack] } as unknown as MediaStream)
      await rejected
      assert.equal(micTrack.stopped, true)
      let requested = false
      await assert.rejects(
        () =>
          screenCapture(
            false,
            false,
            {
              ...devices,
              getDisplayMedia: async () => {
                requested = true
                throw new Error('should not prompt')
              },
            },
            controller.signal,
          ),
        { name: 'AbortError' },
      )
      assert.equal(requested, false)
    },
  )
  Object.assign(globalThis, { MediaStream: originalStream, AudioContext: originalContext })
  Object.assign(globalThis, {
    self: globalThis,
    location: { href: 'file:///media-parity-worker.js' },
    window: { location: { href: 'http://127.0.0.1:3017/kits' } },
  })
  const require = createRequire(import.meta.url),
    create = require('@ffmpeg/core'),
    core = await create({
      wasmBinary: readFileSync(
        path.join(path.dirname(require.resolve('@ffmpeg/core')), 'ffmpeg-core.wasm'),
      ),
    })
  const factory = async () => ({
    on: (event: string, callback: any) =>
      event === 'log' ? core.setLogger(callback) : core.setProgress(callback),
    load: async () => true,
    terminate: () => core.reset(),
    writeFile: async (name: string, data: Uint8Array) => core.FS.writeFile(name, data),
    readFile: async (name: string) => core.FS.readFile(name).slice(),
    exec: async (args: string[], timeout: number) => {
      core.setTimeout(timeout || 180000)
      const exit = core.exec(...args)
      core.reset()
      return exit
    },
    listDir: async (directory: string) =>
      core.FS.readdir(directory).map((name: string) => ({
        name,
        isDir: core.FS.isDir(core.FS.stat(directory + '/' + name).mode),
      })),
  })
  const run = async (slug: string, options: Record<string, string>, files: File[]) =>
    pcm(
      new Uint8Array(
        await (
          await runMedia(slug, input(options, files), {}, factory as any)
        ).files![0]!.blob.arrayBuffer(),
      ),
    )
  const source = wavFile([tone(440, 1, 0.1)])
  await check(
    'normalization reaches the requested measured peak instead of a loudness preset',
    async () => {
      const result = await run('normalize-audio', { targetPeak: '-6' }, [source])
      near(20 * Math.log10(result.peak), -6, 0.05)
    },
  )
  await check('volume trim/fades affect duration and endpoint amplitude', async () => {
    const result = await run(
      'audio-volume',
      { volume: '50', trim: 'true', start: '0.2', duration: '0.4', fadeIn: '0.1', fadeOut: '0.1' },
      [source],
    )
    near(result.duration, 0.4, 0.005)
    near(result.peak, 0.05, 0.001)
    assert.ok(Math.abs(result.data[0]![Math.floor(0.001 * 44100)]!) < 0.003)
  })
  await check(
    'channel extraction, swapping and mono duplication preserve the right signal',
    async () => {
      const stereo = wavFile([tone(440), tone(880)])
      const left = await run('stereo-to-mono', { channelMode: 'extract-left' }, [stereo]),
        right = await run('stereo-to-mono', { channelMode: 'extract-right' }, [stereo]),
        swap = await run('stereo-to-mono', { channelMode: 'swap-left-right' }, [stereo]),
        duplicate = await run('stereo-to-mono', { channelMode: 'duplicate-to-stereo' }, [source])
      near(dominantPitch(left.data[0]!, left.rate)!, 440, 4)
      near(dominantPitch(right.data[0]!, right.rate)!, 880, 5)
      near(dominantPitch(swap.data[0]!, swap.rate)!, 880, 5)
      assert.equal(duplicate.channels, 2)
      assert.deepEqual(duplicate.data[0], duplicate.data[1])
    },
  )
  await check('audio join gap/crossfade durations reflect actual exported samples', async () => {
    const files = [source, wavFile([tone(880, 1, 0.1)])]
    near((await run('audio-joiner', {}, files)).duration, 2, 0.01)
    near((await run('audio-joiner', { joinMode: 'gap', gap: '0.25' }, files)).duration, 2.25, 0.01)
    near(
      (await run('audio-joiner', { joinMode: 'crossfade', crossfade: '0.25' }, files)).duration,
      1.75,
      0.01,
    )
    await assert.rejects(
      () => run('audio-joiner', { joinMode: 'crossfade', crossfade: '2' }, files),
      /longer/,
    )
  })
  await check('silence threshold and pause length determine which gaps are removed', async () => {
    const signal = new Float32Array(Math.round(1.7 * 44100))
    signal.set(tone(440, 0.3), Math.round(0.2 * 44100))
    signal.set(tone(440, 0.3), Math.round(1.2 * 44100))
    const file = wavFile([signal])
    const short = await run('remove-silence', { minSilence: '0.2' }, [file]),
      long = await run('remove-silence', { minSilence: '1' }, [file]),
      ends = await run('remove-silence', { silenceMode: 'trim-ends' }, [file])
    assert.ok(long.duration > short.duration + 0.5)
    near(ends.duration, 1.3, 0.06)
  })
  await check(
    'annualized ROI and freelance tax/day rates use the specified periods and net target',
    async () => {
      const roi = JSON.parse(
        (await runCalculator('roi-calculator', input({ value: '1000', other: '1210', years: '2' })))
          .text!,
      )
      near(roi.annualizedReturnPercent, 10, 1e-6)
      const rate = JSON.parse(
        (
          await runCalculator(
            'freelance-rate-calculator',
            input({
              value: '100000',
              expenses: '20000',
              tax: '20',
              hours: '25',
              weeks: '40',
              dayHours: '8',
            }),
          )
        ).text!,
      )
      near(rate.hourlyRate, 145)
      near(rate.dayRate, 1160)
    },
  )
  await check('CSS blobs export editable elliptical border radii as valid CSS', async () => {
    const result = await runDesign(
      'css-blob-generator',
      input({ radius0: '70', radius4: '25', width: '300' }),
    )
    assert.match(result.text!, /70%.*\/ 25%/)
    assert.ok(minify(`.blob{${result.text}}`).css)
  })
  await check('font metadata validates table bounds and decodes a real name record', async () => {
    const bytes = new Uint8Array(52),
      view = new DataView(bytes.buffer)
    view.setUint32(0, 0x00010000)
    view.setUint16(4, 1)
    bytes.set(new TextEncoder().encode('name'), 12)
    view.setUint32(20, 28)
    view.setUint32(24, 24)
    view.setUint16(30, 1)
    view.setUint16(32, 18)
    view.setUint16(34, 3)
    view.setUint16(38, 0x409)
    view.setUint16(40, 1)
    view.setUint16(42, 6)
    for (let index = 0; index < 3; index++) view.setUint16(46 + index * 2, 'Kit'.charCodeAt(index))
    assert.equal((await inspectFont(bytes)).family, 'Kit')
    view.setUint32(24, 1000)
    await assert.rejects(() => inspectFont(bytes), /beyond/)
  })
  console.log(`\n${checks} DSP, capture, real media and design parity scenarios passed`)
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
