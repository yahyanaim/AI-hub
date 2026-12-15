import { useEffect, useRef, useState } from 'react'
import { history, type Listing } from '@/lib/kits/meeting/history'
import { analyzeWithNvidia } from '@/lib/kits/meeting/analysis'
import {
  newMeeting,
  parseTranscript,
  textLimit,
  type Meeting,
  type Segment,
} from '@/lib/kits/meeting/model'
import { startRecording, type Recording } from '@/lib/kits/meeting/recorder'
import {
  Transcriber,
  decodeAudio,
  type Language,
  type Model,
} from '@/lib/kits/meeting/transcription'

export function useMeeting() {
  const [meeting, setMeeting] = useState(newMeeting)
  const [records, setRecords] = useState<Listing[]>([])
  const [recording, setRecording] = useState<Recording>()
  const [paused, setPaused] = useState(false)
  const [muted, setMuted] = useState(false)
  const [language, setLanguage] = useState<Language>('english')
  const [model, setModel] = useState<Model>('tiny')
  const [device, setDevice] = useState('')
  const [system, setSystem] = useState(false)
  const [live, setLive] = useState(true)
  const [error, setError] = useState('')
  const [storageError, setStorageError] = useState('')
  const [status, setStatus] = useState('')
  const [pending, setPending] = useState(false)
  const [working, setWorking] = useState(false)
  const [audioUrl, setAudioUrl] = useState('')
  const active = useRef(meeting)
  const capture = useRef<AbortController>()
  const task = useRef<AbortController>()
  const speech = useRef<Transcriber>()
  const writes = useRef(Promise.resolve())
  const timeout = useRef<ReturnType<typeof setTimeout>>()
  const dirty = useRef(false)
  const locked = !!recording || working || pending

  function update(changes: Partial<Meeting>) {
    const next = { ...active.current, ...changes }
    active.current = next
    setMeeting(next)
    dirty.current = true
    clearTimeout(timeout.current)
    timeout.current = setTimeout(flush, 600)
  }
  function flush() {
    clearTimeout(timeout.current)
    const item = active.current
    if (dirty.current && (item.audio || item.transcript.length || item.bookmarks.length)) {
      dirty.current = false
      writes.current = writes.current
        .then(async () => {
          await history.save(item)
          setStorageError('')
        })
        .catch(() => {
          setStorageError(
            'Local saving failed. Download the recording and export your notes before leaving.',
          )
        })
    }
    return writes.current
  }
  function replace(item: Meeting) {
    void flush()
    active.current = item
    setMeeting(item)
    setStatus('')
    setError('')
  }
  useEffect(
    () => () => {
      capture.current?.abort()
      task.current?.abort()
      speech.current?.close()
      void flush()
    },
    [],
  )
  useEffect(() => {
    if (!meeting.audio) {
      setAudioUrl('')
      return
    }
    const url = URL.createObjectURL(meeting.audio)
    setAudioUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [meeting.audio])
  useEffect(() => {
    if (!recording) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [recording])
  async function list() {
    try {
      await flush()
      setRecords(await history.list())
    } catch {
      setError('Meeting history requires browser storage.')
    }
  }
  async function open(id: string) {
    await flush()
    const item = await history.open(id)
    if (item) replace(item)
    else setError('This meeting is no longer stored.')
  }
  async function remove(id?: string) {
    await flush()
    if (id) await history.remove(id)
    else await history.clear()
    if (!id || id === active.current.id) replace(newMeeting())
    await list()
  }
  function edit(transcript: Segment[]) {
    update({ transcript, cloud: undefined, checked: [] })
  }
  function importText(text: string, title?: string) {
    const transcript = parseTranscript(text)
    if (title) replace({ ...newMeeting(), name: title })
    edit(transcript)
  }
  function cancel() {
    task.current?.abort()
    speech.current?.close()
    if (pending) capture.current?.abort()
    setPending(false)
    setWorking(false)
    setStatus('Cancelled')
  }
  function transcribe(controller: AbortController) {
    setWorking(true)
    const worker = new Transcriber(
      language,
      setStatus,
      (lines) => {
        if (!lines.length || controller.signal.aborted) return
        const all = [...active.current.transcript, ...lines]
        if (all.length > 2000 || all.reduce((n, s) => n + s.text.length, 0) > textLimit) {
          worker.close('Transcript limit reached. Original audio is still available.')
          return
        }
        edit(all)
      },
      (failure) => {
        if (!controller.signal.aborted) {
          setWorking(false)
          setStatus(active.current.transcript.length ? 'Transcript ready' : 'No speech transcribed')
          if (failure) setError(failure)
        }
      },
      model,
    )
    speech.current = worker
    return worker
  }
  async function record() {
    if (locked) return
    const session = new AbortController()
    capture.current = session
    const controller = new AbortController()
    task.current = controller
    setPending(true)
    setError('')
    setStatus('Waiting for permission…')
    let worker: Transcriber | undefined
    let notice = ''
    try {
      const source = await startRecording({
        device,
        system,
        signal: session.signal,
        message: (value) => {
          notice = value
          setError(value)
        },
        samples: live ? (data) => worker?.samples(data) : undefined,
        done: (audio, duration) => {
          setRecording(undefined)
          setPaused(false)
          setMuted(false)
          if (audio.size) update({ audio, duration })
          else setError('No audio captured. Check microphone access.')
          if (!worker) setStatus('Recording stopped')
        },
      })
      if (session.signal.aborted) return
      const current = active.current
      replace(current.audio || current.transcript.length ? newMeeting() : current)
      setRecording(source)
      if (notice) setError(notice)
      if (live && !notice) {
        try {
          worker = transcribe(controller)
        } catch {
          setWorking(false)
          setError('Whisper could not start. Audio recording continues.')
        }
      }
    } catch (e) {
      if (session.signal.aborted) return
      setStatus('')
      setError(
        e instanceof DOMException
          ? 'Microphone or sharing access was denied or unavailable. Check permissions, or import a file.'
          : (e as Error).message,
      )
    } finally {
      if (!session.signal.aborted) setPending(false)
    }
  }
  async function importAudio(audio: Blob, title?: string) {
    if (locked) return
    const controller = new AbortController()
    task.current = controller
    setWorking(true)
    setError('')
    setStatus('Decoding audio…')
    try {
      const pcm = await decodeAudio(audio, controller.signal)
      if (controller.signal.aborted) return
      // Preserve the previous transcript when retrying a transcription.
      const item = newMeeting()
      replace({
        ...item,
        name: title || active.current.name,
        bookmarks: title ? [] : active.current.bookmarks,
      })
      update({ audio, duration: pcm.length / 16000 })
      transcribe(controller).fromFile(pcm)
    } catch (e) {
      if (controller.signal.aborted) return
      setStatus('')
      setWorking(false)
      setError((e as Error).message)
    }
  }
  async function cloud() {
    if (locked) return
    const controller = new AbortController()
    task.current = controller
    setWorking(true)
    setError('')
    setStatus('Analyzing with NVIDIA…')
    const transcript = active.current.transcript
    try {
      const result = await analyzeWithNvidia(transcript, controller.signal)
      if (!controller.signal.aborted && transcript === active.current.transcript)
        update({ cloud: result, checked: [] })
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message)
    } finally {
      if (!controller.signal.aborted) {
        setWorking(false)
        setStatus('')
      }
    }
  }
  return {
    meeting,
    update,
    replace,
    records,
    list,
    open,
    remove,
    edit,
    importText,
    audioUrl,
    recording,
    record,
    paused,
    muted,
    system,
    device,
    live,
    language,
    setLanguage,
    model,
    setModel,
    setLive,
    setSystem,
    setDevice,
    error,
    setError,
    storageError,
    status,
    setStatus,
    pending,
    working,
    locked,
    importAudio,
    cancel,
    cloud,
    pause() {
      recording?.pause(!paused)
      setPaused(!paused)
    },
    mute() {
      recording?.mute(!muted)
      setMuted(!muted)
    },
  }
}
