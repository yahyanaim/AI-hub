/**
 * Injection tests for chat history sync (lib/server/chat-sync.ts).
 *
 * aihubtools has no SQL database; chat history lives in Upstash Redis. These
 * tests save SQL- and Redis-injection payloads under hostile usernames through
 * the real code against a fake Upstash endpoint and check that:
 * - every payload round-trips unchanged (stored as data, never executed),
 * - only GET and SET are ever sent, as JSON argument arrays,
 * - keys are always aihunt:chat_sync:<32 hex> (no user text in keys),
 * - bad records read back from Redis are re-sanitized.
 *
 * Run: npm run test:sync
 */

process.env.UPSTASH_REDIS_REST_URL = 'https://fake.upstash.io'
process.env.UPSTASH_REDIS_REST_TOKEN = 't'
process.env.VISITOR_HMAC_SECRET = process.env.VISITOR_HMAC_SECRET || 'x'.repeat(48)

const store = new Map<string, string>()
const sent: string[][] = []
;(globalThis as { fetch: typeof fetch }).fetch = (async (_url: string, init: { body: string }) => {
  const cmds = JSON.parse(init.body) as string[][]
  sent.push(...cmds)
  const out = cmds.map((c) => {
    const op = String(c[0]).toUpperCase()
    if (op === 'GET') return { result: store.get(c[1]!) ?? null }
    if (op === 'SET') {
      store.set(c[1]!, c[2]!)
      return { result: 'OK' }
    }
    return { result: null }
  })
  return new Response(JSON.stringify(out), { status: 200 })
}) as unknown as typeof fetch

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`ok    ${label}`)
  } else {
    failed++
    console.error(`FAIL  ${label}`, detail !== undefined ? detail : '')
  }
}

async function run() {
  const { sanitizeChatHistoryPayload, saveUserChatHistory, getUserChatHistory } = await import('../lib/server/chat-sync')

  const payloads = [
    "' OR '1'='1' --",
    "'; DROP TABLE users; --",
    "1; SELECT * FROM sessions WHERE '1'='1",
    'admin\'/*',
    '" UNION SELECT password FROM users --',
    '\r\nFLUSHALL\r\n',
    '*1\r\n$8\r\nFLUSHALL\r\n',
    'x\nDEL aihunt:config:chat_locked',
    'aihunt:chat_sync:*',
    '{"$gt":""}',
    "') ; redis.call('FLUSHALL') --",
  ]
  const usernames = ['sara', "sara' OR '1'='1", '*', 'aihunt:config:chat_locked', 'victim\r\nFLUSHALL']

  for (const user of usernames) {
    const history = sanitizeChatHistoryPayload({
      sessions: [{ id: payloads[1], title: payloads[0], updatedAt: 1, messages: payloads.map((p) => ({ role: 'user', content: p })) }],
      docs: [],
      activeId: payloads[6],
    })!
    const saved = await saveUserChatHistory(user, history)
    const back = await getUserChatHistory(user)
    const same = JSON.stringify(back?.sessions[0]?.messages.map((m) => m.content)) === JSON.stringify(payloads)
    check(`payloads stored as plain data for username ${JSON.stringify(user)}`, saved.ok && same)
  }

  const ops = new Set(sent.map((c) => String(c[0]).toUpperCase()))
  check('only GET and SET are sent to Redis', [...ops].every((o) => o === 'GET' || o === 'SET'), [...ops])
  check('every command is an array of strings', sent.every((c) => Array.isArray(c) && c.every((x) => typeof x === 'string')))
  const keys = [...store.keys()]
  check('keys are aihunt:chat_sync:<32 hex>', keys.length === usernames.length && keys.every((k) => /^aihunt:chat_sync:[a-f0-9]{32}$/.test(k)), keys)
  check('no username text appears in any key', !sent.some((c) => usernames.some((u) => u !== 'sara' && String(c[1]).includes(u))))

  // A bad record already in Redis (legacy or tampered) is re-sanitized on read.
  const victimKey = keys[0]!
  store.set(victimKey, JSON.stringify({ rev: 1, sessions: [{ id: 's1', title: 't', updatedAt: 1, messages: [{ role: 'system', content: 'evil' }, { role: 'user', content: 'ok', extra: 'x' }] }], docs: [], activeId: 's1', updatedAt: 1 }))
  const back = await getUserChatHistory('sara')
  const msgs = back?.sessions[0]?.messages ?? []
  check('records read back from Redis are re-sanitized', msgs.length === 1 && msgs[0]!.role === 'user' && !('extra' in msgs[0]!), msgs)

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) process.exit(1)
}
run()
