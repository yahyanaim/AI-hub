import assert from 'node:assert/strict'
import { createElement } from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { useLiveKitPreview } from '../components/kits/useLiveKitPreview'
import { KITS } from '../lib/kits/catalog'
import { LIVE_PREVIEW_SLUGS, supportsLiveKitPreview } from '../lib/kits/live-preview'
import { runText } from '../lib/kits/engines/text'
import type { KitResult } from '../lib/kits/types'

type Execute = (signal: AbortSignal) => Promise<KitResult>
let renderer: ReactTestRenderer
let checks = 0
const results: KitResult[] = [],
  errors: string[] = [],
  pending: boolean[] = []
const pause = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms))
const settle = () =>
  act(async () => {
    await pause()
  })
function Harness({ execute, enabled = true }: { execute: Execute; enabled?: boolean }) {
  useLiveKitPreview({
    enabled,
    execute,
    delay: 5,
    onResult: (value) => results.push(value),
    onError: (error) => errors.push(error),
    onPending: (value) => pending.push(value),
  })
  return null
}
async function mount(execute: Execute, enabled = true) {
  results.length = errors.length = pending.length = 0
  await act(async () => {
    renderer = create(createElement(Harness, { execute, enabled }))
  })
}
async function update(execute: Execute, enabled = true) {
  await act(async () => {
    renderer.update(createElement(Harness, { execute, enabled }))
  })
}
async function unmount() {
  await act(async () => renderer.unmount())
}
function check(label: string, test: () => void) {
  test()
  checks++
  console.log(`ok    ${label}`)
}
function deferred() {
  let resolve!: (result: KitResult) => void, reject!: (error: Error) => void
  const promise = new Promise<KitResult>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

async function main() {
  let called = 0
  const old: Execute = async () => {
    called++
    return { text: 'old' }
  }
  results.length = errors.length = pending.length = 0
  // Commit both edits before yielding to the event loop. Awaiting between them
  // can legitimately let the first 5 ms debounce expire on a busy machine.
  act(() => {
    renderer = create(createElement(Harness, { execute: old }))
  })
  act(() => {
    renderer.update(createElement(Harness, { execute: async () => ({ text: 'latest' }) }))
  })
  await settle()
  check('typing bursts debounce to the latest input before launching a processor', () => {
    assert.equal(called, 0)
    assert.deepEqual(results, [{ text: 'latest' }])
    assert.equal(pending.at(-1), false)
  })
  await unmount()

  const previous = deferred(),
    latest = deferred()
  let previousSignal!: AbortSignal
  await mount((signal) => {
    previousSignal = signal
    return previous.promise
  })
  await settle()
  await update(() => latest.promise)
  await settle()
  latest.resolve({ text: 'latest' })
  await settle()
  previous.resolve({ text: 'obsolete' })
  await settle()
  check(
    'new input cancels in-flight work and late results cannot overwrite the current preview',
    () => {
      assert.ok(previousSignal.aborted)
      assert.deepEqual(results, [{ text: 'latest' }])
    },
  )
  await unmount()

  const disabled = deferred()
  let disabledSignal!: AbortSignal
  const executeDisabled: Execute = (signal) => {
    disabledSignal = signal
    return disabled.promise
  }
  await mount(executeDisabled)
  await settle()
  await update(executeDisabled, false)
  disabled.reject(new Error('late worker error'))
  await settle()
  check('manual/file mode aborts automatic work and suppresses its late errors', () => {
    assert.ok(disabledSignal.aborted)
    assert.equal(pending.at(-1), false)
    assert.deepEqual(results, [])
    assert.deepEqual(errors, [])
  })
  await unmount()

  const closed = deferred()
  let closedSignal!: AbortSignal
  await mount((signal) => {
    closedSignal = signal
    return closed.promise
  })
  await settle()
  await unmount()
  const notifications = pending.length + results.length + errors.length
  closed.resolve({ text: 'closed' })
  await settle()
  check('leaving a tool cancels its worker and prevents callbacks after unmount', () => {
    assert.ok(closedSignal.aborted)
    assert.equal(pending.length + results.length + errors.length, notifications)
  })

  await mount(() => {
    throw new Error('worker unavailable')
  })
  await settle()
  check(
    'synchronous startup failures become visible errors and leave no stuck pending state',
    () => {
      assert.deepEqual(errors, ['worker unavailable'])
      assert.equal(pending.at(-1), false)
    },
  )
  await update(async () => ({ text: 'recovered' }))
  await settle()
  check('editing again recovers from errors and clears the previous message', () => {
    assert.equal(errors.at(-1), '')
    assert.equal(results.at(-1)?.text, 'recovered')
  })
  await unmount()

  await mount(() =>
    runText('word-counter', {
      text: 'مرحبا بالعالم hello world',
      secondary: '',
      options: {},
      files: [],
    }),
  )
  await settle()
  check('the live hook produces the real multilingual processor result', () =>
    assert.equal(results.at(-1)?.text, '4 words'),
  )
  await unmount()

  check(
    'every automatic operation is registered and side-effecting operations remain explicit',
    () => {
      for (const slug of LIVE_PREVIEW_SLUGS)
        assert.ok(
          KITS.some((kit) => kit.slug === slug),
          slug,
        )
      for (const slug of [
        'http-client',
        'key-pair-generator',
        'password-generator',
        'encrypt-file',
        'camera-recorder',
        'video-speed',
      ])
        assert.equal(supportsLiveKitPreview({ slug }), false, slug)
    },
  )
  console.log(`\n${checks} live preview lifecycle scenarios passed`)
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
