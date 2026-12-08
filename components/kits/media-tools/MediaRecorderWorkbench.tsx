'use client'
/* eslint-disable @next/next/no-img-element -- Captures are local Blob previews. */
import { useEffect, useRef, useState } from 'react'
import type { Kit } from '@/lib/kits/types'
import { screenCapture, recordingMime, type CaptureSource } from '@/lib/kits/media-tools/capture'
import { recordingToWav } from '@/lib/kits/media-tools/audio-dsp'

export function MediaRecorderWorkbench({ kit }: { kit: Kit }) {
  const audio = kit.slug === 'voice-recorder',
    photo = kit.slug === 'webcam-photo',
    screen = kit.slug === 'screen-recorder'
  const [state, setState] = useState<
    'idle' | 'starting' | 'camera' | 'recording' | 'paused' | 'processing'
  >('idle')
  const [url, setUrl] = useState(''),
    [mime, setMime] = useState(''),
    [error, setError] = useState(''),
    [note, setNote] = useState('')
  const [format, setFormat] = useState('auto'),
    [systemAudio, setSystemAudio] = useState(true),
    [microphone, setMicrophone] = useState(false)
  const [delay, setDelay] = useState(3),
    [countdown, setCountdown] = useState(0),
    [mirror, setMirror] = useState(false),
    [elapsed, setElapsed] = useState(0)
  const video = useRef<HTMLVideoElement>(null),
    recorder = useRef<MediaRecorder | null>(null),
    capture = useRef<CaptureSource | null>(null),
    captureAbort = useRef<AbortController | null>(null)
  const chunks = useRef<Blob[]>([]),
    bytes = useRef(0),
    seconds = useRef(0),
    mounted = useRef(true),
    generation = useRef(0)
  const interval = useRef<ReturnType<typeof setInterval> | null>(null),
    photoTimer = useRef<ReturnType<typeof setInterval> | null>(null)
  const stopTimers = () => {
    if (interval.current) clearInterval(interval.current)
    if (photoTimer.current) clearInterval(photoTimer.current)
    interval.current = photoTimer.current = null
  }
  useEffect(() => {
    mounted.current = true
    const operations = generation
    return () => {
      mounted.current = false
      operations.current++
      captureAbort.current?.abort()
      stopTimers()
      if (recorder.current?.state !== 'inactive') recorder.current?.stop()
      void capture.current?.release()
    }
  }, [])
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url)
    },
    [url],
  )
  const active = state === 'camera' || state === 'recording' || state === 'paused'
  const locked = state !== 'idle'
  async function start() {
    const run = ++generation.current
    captureAbort.current?.abort()
    const controller = new AbortController()
    captureAbort.current = controller
    setState('starting')
    setError('')
    setNote('')
    setElapsed(0)
    seconds.current = 0
    let source: CaptureSource | undefined
    try {
      if (!navigator.mediaDevices || (!photo && typeof MediaRecorder === 'undefined'))
        throw new Error(
          'Recording is unavailable in this browser. Use a current browser over HTTPS or localhost.',
        )
      const selected = photo ? '' : recordingMime(audio, format)
      if (screen)
        source = await screenCapture(
          systemAudio,
          microphone,
          navigator.mediaDevices,
          controller.signal,
        )
      else {
        const stream = await navigator.mediaDevices.getUserMedia({ video: !audio, audio: !photo })
        source = {
          stream,
          videoTrack: stream.getVideoTracks()[0],
          systemAudioAvailable: false,
          release: async () => stream.getTracks().forEach((track) => track.stop()),
        }
      }
      if (!mounted.current || run !== generation.current) {
        await source.release()
        return
      }
      capture.current = source
      if (video.current) {
        video.current.srcObject = source.stream
        await video.current.play()
      }
      if (!mounted.current || run !== generation.current) {
        await source.release()
        return
      }
      if (photo) {
        setState('camera')
        return
      }
      if (screen && systemAudio && !source.systemAudioAvailable)
        setNote(
          'This capture source did not share system audio. Choose a browser tab with audio sharing to include it.',
        )
      const next = new MediaRecorder(source.stream, { mimeType: selected })
      recorder.current = next
      chunks.current = []
      bytes.current = 0
      next.ondataavailable = (event) => {
        if (!event.data.size || !mounted.current || run !== generation.current) return
        bytes.current += event.data.size
        if (bytes.current > 128 * 1024 * 1024) {
          setNote('Recording stopped at the 128 MB limit.')
          if (next.state !== 'inactive') next.stop()
          return
        }
        chunks.current.push(event.data)
      }
      next.onerror = () => {
        if (mounted.current) setError('The browser stopped the recorder.')
        if (next.state !== 'inactive') next.stop()
      }
      next.onstop = () => {
        stopTimers()
        const native = new Blob(chunks.current, { type: next.mimeType })
        chunks.current = []
        void (async () => {
          try {
            await source!.release().catch(() => {})
            if (!mounted.current || run !== generation.current) return
            capture.current = null
            setState('processing')
            if (!native.size) throw new Error('The recording was empty. Please try again.')
            let output = native
            if (audio && format === 'wav')
              try {
                output = await recordingToWav(native)
              } catch {
                if (mounted.current && run === generation.current)
                  setError(
                    'WAV conversion failed. The original browser recording is available below.',
                  )
              }
            if (mounted.current && run === generation.current) {
              setMime(output.type)
              setUrl(URL.createObjectURL(output))
            }
          } catch (error) {
            if (mounted.current && run === generation.current) setError((error as Error).message)
          } finally {
            if (mounted.current && run === generation.current) {
              setState('idle')
            }
          }
        })()
      }
      source.videoTrack?.addEventListener(
        'ended',
        () => {
          if (next.state !== 'inactive') next.stop()
        },
        { once: true },
      )
      next.start(1000)
      setState('recording')
      interval.current = setInterval(() => {
        if (next.state === 'recording') {
          seconds.current++
          setElapsed(seconds.current)
          if (seconds.current >= 300) {
            setNote('Recording stopped after five minutes.')
            next.stop()
          }
        }
      }, 1000)
    } catch (error) {
      await source?.release()
      if (mounted.current && run === generation.current) {
        setError((error as Error).message)
        setState('idle')
      }
    }
  }
  async function takePhoto() {
    const current = video.current
    if (!current || current.readyState < 2 || !current.videoWidth) {
      setError('Wait for the camera preview before capturing.')
      return
    }
    setState('processing')
    setError('')
    stopTimers()
    setCountdown(0)
    try {
      const canvas = document.createElement('canvas')
      canvas.width = current.videoWidth
      canvas.height = current.videoHeight
      const context = canvas.getContext('2d')
      if (!context) throw new Error('The camera image could not be drawn.')
      if (mirror) {
        context.translate(canvas.width, 0)
        context.scale(-1, 1)
      }
      context.drawImage(current, 0, 0)
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (value) => (value ? resolve(value) : reject(new Error('The photo could not be saved.'))),
          'image/png',
        ),
      )
      if (mounted.current) {
        setMime(blob.type)
        setUrl(URL.createObjectURL(blob))
      }
    } catch (error) {
      if (mounted.current) setError((error as Error).message)
    } finally {
      await capture.current?.release()
      capture.current = null
      if (mounted.current) setState('idle')
    }
  }
  function beginPhoto() {
    if (countdown) {
      if (photoTimer.current) clearInterval(photoTimer.current)
      photoTimer.current = null
      setCountdown(0)
      return
    }
    if (!delay) {
      void takePhoto()
      return
    }
    let remaining = delay
    setCountdown(remaining)
    photoTimer.current = setInterval(() => {
      remaining--
      if (remaining <= 0) {
        if (photoTimer.current) clearInterval(photoTimer.current)
        photoTimer.current = null
        void takePhoto()
      } else setCountdown(remaining)
    }, 1000)
  }
  function stop() {
    if (recorder.current?.state !== 'inactive') recorder.current?.stop()
  }
  const extension = mime.includes('wav')
    ? 'wav'
    : mime.includes('png')
      ? 'png'
      : mime.includes('mp4')
        ? audio
          ? 'm4a'
          : 'mp4'
        : mime.includes('ogg')
          ? 'ogg'
          : 'webm'
  return (
    <section className="liquid-glass-card mx-auto w-full max-w-4xl rounded-2xl p-6 sm:p-8">
      <div className="mb-6 flex flex-wrap items-end gap-5">
        {!photo && (
          <label className="min-w-44 text-xs">
            Save format
            <select
              value={format}
              disabled={locked}
              onChange={(event) => setFormat(event.target.value)}
              className="input mt-2 w-full"
            >
              <option value="auto">Browser default</option>
              <option value="webm">WebM</option>
              <option value={audio ? 'm4a' : 'mp4'}>{audio ? 'M4A' : 'MP4'}</option>
              {audio && <option value="wav">WAV</option>}
            </select>
          </label>
        )}
        {screen && (
          <>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={systemAudio}
                disabled={locked}
                onChange={(event) => setSystemAudio(event.target.checked)}
              />
              System audio
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={microphone}
                disabled={locked}
                onChange={(event) => setMicrophone(event.target.checked)}
              />
              Microphone
            </label>
          </>
        )}
        {photo && (
          <>
            <label className="text-xs">
              Countdown
              <select
                value={delay}
                disabled={locked}
                onChange={(event) => setDelay(Number(event.target.value))}
                className="input mt-2"
              >
                <option value={0}>No delay</option>
                <option value={3}>3 seconds</option>
                <option value={5}>5 seconds</option>
                <option value={10}>10 seconds</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={mirror}
                disabled={state === 'processing' || countdown > 0}
                onChange={(event) => setMirror(event.target.checked)}
              />
              Mirror photo
            </label>
          </>
        )}
      </div>
      {!audio && (
        <div className={active ? 'relative mb-5' : 'hidden'}>
          <video
            ref={video}
            autoPlay
            muted
            playsInline
            className="max-h-[60vh] w-full rounded-xl bg-black"
            style={{ transform: photo && mirror ? 'scaleX(-1)' : undefined }}
          />
          {countdown > 0 && (
            <span
              role="status"
              aria-live="assertive"
              className="absolute inset-0 grid place-items-center text-7xl font-bold text-white drop-shadow-lg"
            >
              {countdown}
            </span>
          )}
        </div>
      )}
      {url &&
        (photo ? (
          <img src={url} alt="Captured photo" className="mb-5 max-h-96 rounded-xl" />
        ) : audio ? (
          <audio src={url} controls className="mb-5 w-full" />
        ) : (
          <video src={url} controls playsInline className="mb-5 max-h-96 w-full rounded-xl" />
        ))}
      <div className="flex flex-wrap items-center gap-3">
        {state === 'idle' && (
          <button
            onClick={() => void start()}
            className="liquid-glass-btn-accent rounded-full px-6 py-3 text-sm font-semibold"
          >
            {photo ? 'Open camera' : 'Start recording'}
          </button>
        )}
        {state === 'camera' && (
          <>
            <button
              onClick={beginPhoto}
              className="liquid-glass-btn-accent rounded-full px-6 py-3 text-sm font-semibold"
            >
              {countdown ? 'Cancel countdown' : 'Capture photo'}
            </button>
            <button
              onClick={() => {
                stopTimers()
                setCountdown(0)
                void capture.current?.release()
                capture.current = null
                setState('idle')
              }}
              className="liquid-glass-btn rounded-full px-5 py-3 text-sm"
            >
              Close camera
            </button>
          </>
        )}
        {(state === 'recording' || state === 'paused') && (
          <>
            <button
              onClick={stop}
              className="liquid-glass-btn-accent rounded-full px-6 py-3 text-sm"
            >
              Stop recording
            </button>
            <button
              onClick={() => {
                const next = recorder.current
                if (next?.state === 'recording') {
                  next.pause()
                  setState('paused')
                } else if (next?.state === 'paused') {
                  next.resume()
                  setState('recording')
                }
              }}
              className="liquid-glass-btn rounded-full px-5 py-3 text-sm"
            >
              {state === 'paused' ? 'Resume' : 'Pause'}
            </button>
            <span role="timer" className="font-mono text-sm">
              {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}
            </span>
          </>
        )}
        {(state === 'starting' || state === 'processing') && (
          <span role="status" className="text-sm text-muted-foreground">
            {state === 'starting' ? 'Opening capture…' : 'Preparing download…'}
          </span>
        )}
        {url && (
          <a
            href={url}
            download={`${photo ? 'photo' : 'recording'}.${extension}`}
            className="liquid-glass-btn rounded-full px-5 py-3 text-sm"
          >
            Download {extension.toUpperCase()}
          </a>
        )}
      </div>
      <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
        {photo
          ? 'Photos are captured locally. Your browser asks for camera access when you open it.'
          : 'Recordings stay on this device. Maximum recording: five minutes of recorded time and 128 MB. Audio formats and system sound sharing depend on your browser.'}
      </p>
      {note && (
        <p role="status" className="mt-4 text-sm text-muted-foreground">
          {note}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </section>
  )
}
