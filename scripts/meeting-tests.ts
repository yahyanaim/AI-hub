import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'
import { unzipSync, strFromU8 } from 'fflate'
import { PDFDocument } from 'pdf-lib'
import { getKit, kitHref } from '../lib/kits/catalog'
import {
  metrics,
  localInsights,
  newMeeting,
  parseTranscript,
  transcriptText,
} from '../lib/kits/meeting/model'
import * as analysis from '../lib/kits/meeting/analysis'
import { exportMeeting } from '../lib/kits/meeting/export'
import { startRecording } from '../lib/kits/meeting/recorder'
import { Transcriber } from '../lib/kits/meeting/transcription'

const sample =
  '1\n00:00:01,000 --> 00:00:04,000\nYou: Who is presenting?\n\n2\n00:00:05,200 --> 00:00:08,200\nSara: I will present by Tuesday.'
async function transcripts() {
  const kit = getKit('meeting-studio')!
  assert.equal(kitHref(kit), '/kits/media/meeting-studio')
  const transcript = parseTranscript(sample)
  assert.deepEqual(metrics(transcript), { speakers: 2, talk: 50, pace: 80, questions: 1 })
  assert.equal(metrics([]).questions, null)
  const notes = parseTranscript(
    'Who is presenting?\nWe agreed to review the report.\nسأكتب الملخص غدًا.\nJe vais appeler lundi.',
  )
  assert.deepEqual(metrics(notes), { speakers: null, talk: null, pace: null, questions: 1 })
  assert.deepEqual(localInsights(notes).decisions, ['We agreed to review the report.'])
  assert.deepEqual(localInsights(notes).actions, ['سأكتب الملخص غدًا.', 'Je vais appeler lundi.'])
  assert.equal(metrics([...transcript, ...transcript]).talk, null)
  assert.equal(metrics(parseTranscript('من يتكلم؟')).questions, 1)
  assert.throws(() => parseTranscript(' '.repeat(120001)))
  assert.throws(() => parseTranscript('1\n00:00:03,000 --> 00:00:02,000\nInvalid'))
  assert.equal(parseTranscript(transcriptText(transcript))[1]!.start, 5)
  assert.equal(
    parseTranscript('WEBVTT\n\n00:00.000 --> 00:05.000\n<v Sara>Hi</v>')[0]!.speaker,
    'Sara',
  )
  const insights = localInsights(transcript)
  assert.deepEqual(insights.actions, ['Sara: I will present by Tuesday.'])
  const meeting = {
    ...newMeeting(),
    name: 'Meeting <A&B>',
    transcript,
    audio: new Blob(['private-audio']),
  }
  const text = async (format: 'srt' | 'md' | 'txt' | 'json' | 'vtt') =>
    (await exportMeeting(meeting, insights, format)).text()
  assert.deepEqual(parseTranscript(await text('srt')), transcript)
  assert.deepEqual(parseTranscript(await text('vtt')), transcript)
  assert.match(await text('md'), /- \[ \] Sara: I will present by Tuesday/)
  assert.match(await text('txt'), /\[00:00:01\] You: Who/)
  assert.deepEqual(JSON.parse(await text('json')).transcript, transcript)
  assert.ok(!('audio' in JSON.parse(await text('json'))))
  await assert.rejects(exportMeeting({ ...meeting, transcript: notes }, insights, 'srt'))
  const doc = await exportMeeting(meeting, insights, 'docx')
  const document = strFromU8(
    unzipSync(new Uint8Array(await doc.arrayBuffer()))['word/document.xml']!,
  )
  assert.match(document, /Meeting &lt;A&amp;B&gt;/)
  assert.match(document, /Sara: I will present/)
  const saved = global.fetch
  try {
    global.fetch = async (url) => new Response(readFileSync('public' + String(url)))
    const pdf = await exportMeeting({ ...meeting, transcript: notes }, localInsights(notes), 'pdf')
    assert.equal((await PDFDocument.load(await pdf.arrayBuffer())).getPageCount(), 1)
  } finally {
    global.fetch = saved
  }
}

async function cloud() {
  const file = readFileSync('app/api/meeting/analysis/route.ts', 'utf8')
  const compiled = transpileModule(file, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  })
  const response = { summary: [0], actions: [], decisions: [], questions: [] }
  const mocks: Record<string, unknown> = {
    'next/server': {
      NextResponse: { json: (body: unknown, init: ResponseInit) => Response.json(body, init) },
    },
    '@/lib/server/auth': { isCrossSiteRequest: () => false },
    '@/lib/server/user-session': { getActiveUserSessionFromRequest: () => ({ username: 'test' }) },
    '@/lib/server/budget-config': { getBudgetConfig: () => ({ chatMaxConcurrent: 1 }) },
    '@/lib/server/bot-guard': { checkExpensiveAiBotGuard: () => ({ ok: true }) },
    '@/lib/server/chat-lock': { isChatLocked: () => false },
    '@/lib/server/visitor': {
      resolveVisitorIdentity: () => ({ ipHash: 'test', deviceHash: 'test' }),
      attachVisitorCookie() {},
    },
    '@/lib/server/nvidia-models': {
      DEFAULT_CHAT_MODEL: 'test',
      supportsDisableThinkingKwargs: () => false,
    },
    '@/lib/kits/meeting/analysis': analysis,
  }
  let spent = 0,
    released = 0,
    allow = true,
    calls = 0
  mocks['@/lib/server/quota'] = {
    utcMinuteKey: Date.now,
    utcHourKey: Date.now,
    utcDayKey: Date.now,
    utcMonthKey: Date.now,
    secondsUntilNextUtcDay: () => 120,
    secondsUntilNextUtcMonth: () => 160,
    acquireAiExecutionBudget(endpoint: string, _: unknown, specs: unknown[]) {
      assert.equal(endpoint, 'chat')
      assert.equal(specs.length, 10)
      if (!allow) return { ok: false, error: 'limited', status: 429 }
      spent++
      return {
        ok: true,
        release() {
          released++
        },
      }
    },
  }
  const route = {} as { POST: (request: Request) => Promise<Response> }
  const provider = async (_: string, init: RequestInit) => {
    calls++
    const body = JSON.parse(String(init.body))
    assert.ok(body.max_tokens <= 1200)
    return Response.json({ choices: [{ message: { content: JSON.stringify(response) } }] })
  }
  new Function('require', 'exports', 'fetch', 'process', compiled.outputText)(
    (name: string) => mocks[name],
    route,
    provider,
    { env: { NVIDIA_API_KEY: 'test' } },
  )
  async function send(consent: boolean, quote = 'We agreed.') {
    const body = JSON.stringify({ consent, quotes: [quote] })
    return route.POST(
      new Request('https://test.invalid/api/meeting/analysis', {
        method: 'POST',
        body,
        headers: { 'Content-Type': 'application/json', 'Content-Length': String(body.length) },
      }),
    )
  }
  assert.equal((await send(false)).status, 400)
  assert.equal((await send(true, 'x'.repeat(16001))).status, 400)
  assert.equal(spent, 0)
  assert.deepEqual(await (await send(true)).json(), response)
  assert.equal(analysis.selectedInsights(response, ['We agreed.']).summary[0], 'We agreed.')
  response.summary = [99]
  assert.equal((await send(true)).status, 502)
  allow = false
  assert.equal((await send(true)).status, 429)
  assert.equal(calls, 2)
  assert.equal(released, spent)
}

async function capture() {
  const closed: string[] = []
  const track = (name: string) => ({ enabled: true, stop: () => closed.push(name) })
  const stream = (name: string) => {
    const audio = track(name)
    return {
      getTracks: () => [audio],
      getAudioTracks: () => [audio],
      getVideoTracks: () => [track('video')],
    }
  }
  const mic = stream('mic')
  const mediaDevices = {
    getUserMedia: async () => mic,
    getDisplayMedia: async () => stream('shared'),
  }
  class Context {
    createMediaStreamDestination() {
      return { stream: stream('mixed') }
    }
    createMediaStreamSource() {
      return { connect() {} }
    }
    createAnalyser() {
      return {}
    }
    createDynamicsCompressor() {
      return { threshold: { value: 0 }, connect() {} }
    }
    async resume() {}
    async close() {
      closed.push('context')
    }
  }
  class Recorder {
    static isTypeSupported() {
      return true
    }
    state = 'inactive'
    ondataavailable!: (e: { data: Blob }) => void
    onstop!: () => void
    start() {
      this.state = 'recording'
    }
    stop() {
      this.state = 'inactive'
      this.ondataavailable({ data: new Blob(['audio']) })
      queueMicrotask(this.onstop)
    }
    resume() {
      assert.equal(this.state, 'paused')
      this.state = 'recording'
    }
    pause() {
      assert.equal(this.state, 'recording')
      this.state = 'paused'
    }
  }
  Object.assign(globalThis, { window: globalThis, AudioContext: Context, MediaRecorder: Recorder })
  Object.defineProperty(globalThis, 'navigator', { value: { mediaDevices }, configurable: true })
  let resolve!: (blob: Blob) => void
  const completed = new Promise<Blob>((r) => {
    resolve = r
  })
  const options = {
    system: true,
    device: '',
    signal: new AbortController().signal,
    message() {},
    done: resolve,
  }
  const session = await startRecording(options)
  session.mute(true)
  assert.equal(mic.getAudioTracks()[0]!.enabled, false)
  session.pause(true)
  const paused = session.seconds()
  assert.equal(session.seconds(), paused)
  session.pause(false)
  session.stop()
  assert.equal(await (await completed).text(), 'audio')
  assert.ok(['mic', 'shared', 'mixed', 'context'].every((value) => closed.includes(value)))
  closed.length = 0
  mediaDevices.getUserMedia = async () => {
    throw new DOMException('Denied', 'NotAllowedError')
  }
  await assert.rejects(startRecording(options), /Denied/)
  assert.deepEqual(closed, ['shared', 'context'])
  closed.length = 0
  const controller = new AbortController()
  mediaDevices.getUserMedia = async () => {
    controller.abort()
    return mic
  }
  await assert.rejects(startRecording({ ...options, system: false, signal: controller.signal }))
  assert.ok(closed.includes('mic'))
}

function workerTest() {
  const offsets: number[] = []
  let terminated = false
  let dispatch!: (type: string) => void
  class TestWorker {
    onmessage!: (e: unknown) => void
    constructor() {
      dispatch = (type) => this.onmessage({ data: { type, segments: [] } })
    }
    postMessage(message: { pcm?: Float32Array; offset: number }) {
      if (message.pcm) {
        offsets.push(message.offset)
        structuredClone(message, { transfer: [message.pcm.buffer] })
      }
    }
    terminate() {
      terminated = true
    }
  }
  Object.assign(globalThis, { Worker: TestWorker })
  const transcriber = new Transcriber(
    'arabic',
    () => {},
    () => {},
    () => {},
  )
  transcriber.fromFile(new Float32Array(16000 * 52))
  dispatch('ready')
  dispatch('result')
  dispatch('result')
  dispatch('result')
  assert.deepEqual(offsets, [0, 24, 48])
  assert.ok(terminated)
}
async function main() {
  await transcripts()
  await cloud()
  await capture()
  workerTest()
  console.log(
    'Meeting Studio passed transcript, analytics, export, provider, simulated audio and worker lifecycle checks.',
  )
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
