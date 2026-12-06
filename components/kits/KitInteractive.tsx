/* eslint-disable @next/next/no-img-element -- Captured photos are local Blob previews. */
'use client'

import { useEffect, useRef, useState } from 'react'
import type { Kit } from '@/lib/kits/types'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'

export function KitClock({ kit }: { kit: Kit }) {
  const [now, setNow] = useState(0),
    [running, setRunning] = useState(false),
    [seconds, setSeconds] = useState(kit.slug === 'pomodoro-timer' ? 1500 : 300),
    [elapsed, setElapsed] = useState(0),
    [zone, setZone] = useState('Africa/Casablanca'),
    [target, setTarget] = useState(''),
    [error, setError] = useState('')
  const started = useRef(0),
    previous = useRef(0)
  useEffect(() => {
    setNow(Date.now())
    const timer = setInterval(() => {
      const time = Date.now()
      setNow(time)
      if (started.current) setElapsed(previous.current + time - started.current)
    }, 100)
    return () => clearInterval(timer)
  }, [])
  const stopwatch = kit.slug === 'stopwatch',
    countdown = kit.slug === 'countdown-timer',
    clock = kit.slug === 'world-clock'
  const remaining = countdown
    ? Math.max(0, new Date(target).valueOf() - now)
    : stopwatch
      ? elapsed
      : Math.max(0, seconds * 1000 - elapsed)
  const valid = Number.isFinite(remaining),
    display = valid
      ? `${Math.floor(remaining / 3600000)
          .toString()
          .padStart(2, '0')}:${Math.floor((remaining / 60000) % 60)
          .toString()
          .padStart(2, '0')}:${Math.floor((remaining / 1000) % 60)
          .toString()
          .padStart(2, '0')}`
      : '00:00:00'
  let worldTime = '—'
  try {
    if (now)
      worldTime = new Intl.DateTimeFormat('en-GB', {
        timeZone: zone,
        dateStyle: 'full',
        timeStyle: 'medium',
      }).format(now)
  } catch {
    worldTime = 'Enter a valid IANA timezone, e.g. Europe/Paris.'
  }
  return (
    <section className="liquid-glass-card mx-auto max-w-3xl rounded-2xl p-6 sm:p-10">
      {clock ? (
        <label className="block text-sm">
          Timezone
          <input
            className="input mt-2 w-full"
            value={zone}
            onChange={(e) => setZone(e.target.value)}
          />
        </label>
      ) : countdown ? (
        <label className="block text-sm">
          Count down to (your local time)
          <input
            type="datetime-local"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            className="input mt-2 w-full"
          />
        </label>
      ) : !stopwatch ? (
        <label className="block text-sm">
          Duration (minutes)
          <input
            type="number"
            min="0.1"
            max="1440"
            step="0.1"
            value={seconds / 60}
            disabled={running}
            onChange={(e) => {
              setSeconds(Math.max(6, Number(e.target.value) * 60))
              setElapsed(0)
              previous.current = 0
            }}
            className="input mt-2 w-full"
          />
        </label>
      ) : null}
      <div
        role="timer"
        className="my-10 text-center font-mono text-3xl font-semibold tabular-nums sm:text-5xl"
      >
        {clock ? <span className="text-xl leading-relaxed sm:text-2xl">{worldTime}</span> : display}
      </div>
      {!clock && !countdown && (
        <div className="flex justify-center gap-3">
          <button
            onClick={() => {
              if (running) {
                previous.current += Date.now() - started.current
                started.current = 0
              } else started.current = Date.now()
              setRunning((v) => !v)
            }}
            className="liquid-glass-btn-accent rounded-full px-6 py-3 text-sm font-semibold"
          >
            {running ? 'Pause' : 'Start'}
          </button>
          <button
            onClick={() => {
              setRunning(false)
              started.current = 0
              previous.current = 0
              setElapsed(0)
              setError('')
            }}
            className="liquid-glass-btn rounded-full px-6 py-3 text-sm"
          >
            Reset
          </button>
        </div>
      )}
      {!clock && !stopwatch && valid && remaining === 0 && (elapsed > 0 || target) && (
        <p className="mt-4 text-center text-sm text-brand-orange" role="status">
          Time is up.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}

export function KitRecorder({ kit }: { kit: Kit }) {
  const [recording, setRecording] = useState(false),
    [url, setUrl] = useState(''),
    [error, setError] = useState(''),
    [mime, setMime] = useState('video/webm')
  const recorder = useRef<MediaRecorder | null>(null),
    stream = useRef<MediaStream | null>(null),
    video = useRef<HTMLVideoElement | null>(null),
    chunks = useRef<Blob[]>([]),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    mounted = useRef(true)
  const audio = kit.slug === 'voice-recorder',
    photo = kit.slug === 'webcam-photo'
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (recorder.current?.state === 'recording') recorder.current.stop()
      stream.current?.getTracks().forEach((t) => t.stop())
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url)
    },
    [url],
  )
  async function start() {
    setError('')
    try {
      if (!navigator.mediaDevices || (!photo && typeof MediaRecorder === 'undefined'))
        throw new Error(
          'Recording is not supported in this browser. Try a current desktop browser over HTTPS.',
        )
      const source =
        kit.slug === 'screen-recorder'
          ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
          : await navigator.mediaDevices.getUserMedia({ video: !audio, audio: !photo })
      if (!mounted.current) {
        source.getTracks().forEach((t) => t.stop())
        return
      }
      stream.current = source
      if (video.current) {
        video.current.srcObject = source
        await video.current.play()
      }
      if (photo) {
        setRecording(true)
        return
      }
      const type = [
        audio ? 'audio/webm' : 'video/webm;codecs=vp9,opus',
        audio ? 'audio/mp4' : 'video/mp4',
        audio ? 'audio/ogg' : 'video/webm',
      ].find((t) => MediaRecorder.isTypeSupported(t))
      const next = new MediaRecorder(source, type ? { mimeType: type } : undefined)
      recorder.current = next
      chunks.current = []
      setMime(next.mimeType)
      next.ondataavailable = (e) => {
        if (e.data.size) chunks.current.push(e.data)
      }
      next.onstop = () => {
        if (mounted.current) {
          const blob = new Blob(chunks.current, { type: next.mimeType })
          setUrl(URL.createObjectURL(blob))
          setRecording(false)
        }
        chunks.current = []
        source.getTracks().forEach((t) => t.stop())
        if (timer.current) clearTimeout(timer.current)
      }
      source.getVideoTracks()[0]?.addEventListener(
        'ended',
        () => {
          if (next.state === 'recording') next.stop()
        },
        { once: true },
      )
      next.start(1000)
      setRecording(true)
      timer.current = setTimeout(() => {
        if (next.state === 'recording') next.stop()
      }, 300000)
    } catch (e) {
      stream.current?.getTracks().forEach((t) => t.stop())
      setError(e instanceof Error ? e.message : 'Recording could not start.')
    }
  }
  function stop() {
    if (photo && video.current) {
      const v = video.current,
        c = document.createElement('canvas')
      c.width = v.videoWidth
      c.height = v.videoHeight
      c.getContext('2d')?.drawImage(v, 0, 0)
      c.toBlob((blob) => {
        if (blob && mounted.current) {
          setMime('image/png')
          setUrl(URL.createObjectURL(blob))
        }
      })
      stream.current?.getTracks().forEach((t) => t.stop())
      setRecording(false)
    } else if (recorder.current?.state === 'recording') recorder.current.stop()
  }
  return (
    <section className="liquid-glass-card rounded-2xl p-6">
      <p className="mb-5 text-sm text-muted-foreground">
        {photo
          ? 'Allow camera access, frame your photo, then capture it.'
          : 'Allow access when your browser asks. Recordings stay on your device. Maximum recording: 5 minutes.'}
      </p>
      {!audio && (
        <video
          ref={video}
          autoPlay
          muted
          playsInline
          className={recording ? 'mb-5 max-h-96 w-full rounded-xl bg-black' : 'hidden'}
        />
      )}
      {url &&
        (photo ? (
          <img src={url} alt="Captured photo" className="mb-5 max-h-96 rounded-xl" />
        ) : audio ? (
          <audio src={url} controls className="mb-5 w-full" />
        ) : (
          <video src={url} controls playsInline className="mb-5 max-h-96 w-full rounded-xl" />
        ))}
      <div className="flex flex-wrap gap-3">
        <button
          onClick={recording ? stop : start}
          className="liquid-glass-btn-accent rounded-full px-6 py-3 text-sm font-semibold"
        >
          {recording
            ? photo
              ? 'Capture photo'
              : 'Stop recording'
            : photo
              ? 'Open camera'
              : 'Start recording'}
        </button>
        {url && (
          <a
            href={url}
            download={`recording.${mime.includes('png') ? 'png' : mime.includes('mp4') ? 'mp4' : mime.includes('ogg') ? 'ogg' : 'webm'}`}
            className="liquid-glass-btn flex items-center gap-2 rounded-full px-6 py-3 text-sm"
          >
            <FacetedGlyph kind="download" size={15} /> Download
          </a>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </section>
  )
}
