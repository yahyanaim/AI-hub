/* eslint-disable @next/next/no-img-element -- Captured photos are local Blob previews. */
'use client'

import { useEffect, useRef, useState } from 'react'
import type { Kit } from '@/lib/kits/types'
import { MediaRecorderWorkbench } from './media-tools/MediaRecorderWorkbench'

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
  return <MediaRecorderWorkbench kit={kit} />
}
