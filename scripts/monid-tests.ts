import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { setTimeout as wait } from 'node:timers/promises'
import { NextRequest } from 'next/server'
import { getKit } from '../lib/kits/catalog'
import { socialTools, type SocialSlug, type SocialField } from '../lib/kits/social-media/catalog'
import { fillPost, missingPostId, redditPostId } from '../lib/kits/social-media/reddit'
import { asCsv } from '../lib/kits/social-media/export'
import { endpoints } from '../lib/server/monid/endpoints'
import { parseLookup, boundedJson, SocialError } from '../lib/server/monid/input'
import { bindSchema, ensureFree } from '../lib/server/monid/schema'
import { readRun } from '../lib/server/monid/results'
import { lease, limits, lifetime, switchOff, status } from '../lib/server/monid/quota'
import {
  executionMs,
  inspectionMs,
  joinMs,
  minimumRemainingSeconds,
  ownerSeconds,
} from '../lib/server/monid/timing'
import { execute } from '../lib/server/monid/client'
import { POST, maxDuration } from '../app/api/kits/social-media/route'
import { POST as admin } from '../app/api/admin/monid/route'

const slugs = Object.keys(socialTools) as SocialSlug[]
const sample: Record<SocialField, string> = {
  query: 'public examples',
  channel: 'UC' + 'a'.repeat(22),
  video: 'abcdefghijk',
  clip: 'https://www.tiktok.com/@a/video/1234567890123456789',
  user: 'reader',
  creator: '@creator',
  post: 'abcd123',
  community: 'r/example',
}
// Minimal structural fixtures from authenticated /v1/inspect. No credentials or provider data.
const contractsByPath: Record<(typeof endpoints)[SocialSlug], [string, number, number, number]> = {
  '/free/youtube/transcript': ['video', 11, 500, 0],
  '/free/youtube/search': ['query', 1, 200, 10],
  '/free/youtube/video': ['video', 11, 500, 0],
  '/free/youtube/comments': ['video', 11, 500, 20],
  '/free/youtube/channel': ['channel', 2, 500, 0],
  '/free/youtube/channel-videos': ['channel', 2, 500, 10],
  '/free/tiktok/search': ['query', 1, 200, 20],
  '/free/tiktok/profile': ['handle', 1, 200, 0],
  '/free/tiktok/video': ['video', 15, 500, 0],
  '/free/tiktok/transcript': ['video', 15, 500, 0],
  '/free/tiktok/comments': ['video', 15, 500, 20],
  '/free/tiktok/videos': ['handle', 1, 200, 10],
  '/free/reddit/search': ['query', 1, 300, 10],
  '/free/reddit/subreddit-posts': ['subreddit', 2, 200, 25],
  '/free/reddit/post': ['post', 3, 500, 0],
  '/free/reddit/comments': ['post', 3, 500, 25],
  '/free/reddit/user': ['handle', 1, 200, 0],
}
const price = { type: 'PER_CALL', amount: { value: 0, currency: 'USD' } }
const metadata = (slug: SocialSlug) => {
  const [name, minLength, maxLength, limit] = contractsByPath[endpoints[slug]]
  return {
    provider: 'sft',
    endpoint: endpoints[slug],
    method: 'POST',
    price,
    offer: { label: 'Free tier' },
    notes: [],
    input: {
      bodyType: 'json',
      body: {
        type: 'object',
        required: [name],
        additionalProperties: false,
        properties: {
          [name]: { type: 'string', minLength, maxLength },
          ...(limit ? { limit: { type: 'integer', minimum: 1, maximum: limit } } : {}),
        },
      },
    },
  }
}
const complete = (slug: SocialSlug, output: unknown) => ({
  provider: 'sft',
  endpoint: endpoints[slug],
  status: 'COMPLETED',
  price,
  providerResponse: { httpStatus: 200 },
  output,
})
const search = 'youtube-video-search'
const query = (value: string) => parseLookup({ slug: search, value })
const user = (i = 0) => ({ ip: 'ip' + i, user: 'u' + i, device: 'd' + i })
const rejects = (code: string) => (e: unknown) => e instanceof SocialError && e.code === code
const request = (body: unknown, headers: Record<string, string> = {}) =>
  new NextRequest('https://local.test/api/kits/social-media', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'user-agent': 'Browser for tests', ...headers },
    body: JSON.stringify(body),
  })
const key = 'mock-contract-only-token'
const env = process.env
for (const name of Object.keys(env))
  if (name.startsWith('MONID_') && name !== 'MONID_TEST_REDIS') delete env[name]
Object.assign(env, {
  MONID_ENABLED: 'true',
  MONID_API_KEY: key,
  UPSTASH_REDIS_REST_URL: 'https://redis.invalid',
  UPSTASH_REDIS_REST_TOKEN: 'test',
  VISITOR_HMAC_SECRET: 'a'.repeat(40),
  TURNSTILE_SECRET_KEY: '',
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: '',
})

async function contracts() {
  assert.equal(slugs.length, 17)
  assert.equal(new Set(Object.values(endpoints)).size, 17)
  for (const slug of slugs) {
    const { field, group, platform } = socialTools[slug]
    assert.equal(getKit(slug)?.engine, 'social-media')
    assert.ok(endpoints[slug].startsWith('/free/' + platform.toLowerCase() + '/'))
    const lookup = parseLookup({ slug, value: sample[field] })
    const input = bindSchema(lookup, metadata(slug))
    const [name, , , limit] = contractsByPath[endpoints[slug]]
    assert.deepEqual(input, { body: { [name]: lookup.value, ...(limit ? { limit } : {}) } })
    const output =
      group === 'transcript'
        ? { segments: [{ text: '<b>Hello</b>', startMs: 1250 }] }
        : group === 'comments'
          ? { comments: [{ author: 'A', text: 'Thanks' }] }
          : group === 'search'
            ? { items: [{ title: 'Test', viewCount: 0 }], hasMore: true }
            : group === 'profile'
              ? { username: 'Creator', stats: { followers: 10 } }
              : { title: 'Title', score: -1 }
    const data = readRun(complete(slug, output), lookup)
    assert.equal(data.rows.length, 1)
    if (group === 'transcript') assert.equal(data.rows[0]?.text, 'Hello')
    if (group === 'search') {
      assert.equal('nextPage' in data, false)
      assert.equal(data.rows[0]?.metrics.Views, 0)
    }
    if (group === 'profile')
      assert.equal(
        data.rows[0]?.metrics[
          platform === 'Reddit' ? 'Karma' : platform === 'YouTube' ? 'Subscribers' : 'Followers'
        ],
        10,
      )
    if (group === 'transcript') assert.equal(data.rows[0]?.timestamp, '1.25s')
    assert.throws(
      () => bindSchema(lookup, { ...metadata(slug), endpoint: '/paid/test' }),
      rejects('unverified'),
    )
    assert.throws(
      () => readRun(complete(slug, { error: 'sensitive' }), lookup),
      rejects('provider'),
    )
  }
  for (const invalid of [
    undefined,
    {},
    'free',
    { ...price, type: ['PER_CALL'] },
    { ...price, amount: '0' },
    { ...price, amount: 0.01 },
    { ...price, flatFee: 1 },
    { ...price, notes: ['paid'] },
    { ...price, extra: 1 },
    { ...price, amount: { value: 0.01, currency: 'USD' } },
    { ...price, amount: { value: '0', currency: 'USD' } },
    { ...price, amount: { value: 0, currency: 'EUR' } },
    { ...price, amount: { value: 0, currency: 'USD', fee: 1 } },
  ])
    assert.throws(() => ensureFree(invalid))
  for (const value of [
    'https://youtube.com.example.com/watch?v=abcdefghijk',
    'https://www.youtube.com:1000/watch?v=abcdefghijk',
    'file:///test',
    'https://youtube.com@other.test',
    'http://127.0.0.1',
    'https://www.tiktok.com/@example',
    '',
  ])
    assert.throws(() => parseLookup({ slug: 'youtube-video-analytics', value }))
  for (const body of [
    { slug: 'constructor', value: 'x' },
    { slug: '__proto__', value: 'x' },
    { slug: search, value: 'x', endpoint: '/free/youtube/search' },
    { slug: search, value: 'x', page: 2 },
    { slug: search, value: 'x', page: -1 },
    { slug: search, value: 'x', page: 1.5 },
    { slug: search, value: 'x'.repeat(121) },
  ])
    assert.throws(() => parseLookup(body))
  assert.equal(
    lease(parseLookup({ slug: 'youtube-video-analytics', value: 'abcdefghijk' })).hash,
    lease(
      parseLookup({
        slug: 'youtube-video-analytics',
        value: 'https://youtu.be/abcdefghijk?si=ignored',
      }),
    ).hash,
  )
  const info = metadata(search)
  const differentSchema = (overrides: Record<string, unknown>) => ({
    ...info,
    input: { ...info.input, body: { ...info.input.body, ...overrides } },
  })
  assert.throws(
    () => bindSchema(query('test'), differentSchema({ required: ['other'] })),
    rejects('unverified'),
  )
  assert.throws(
    () =>
      bindSchema(
        query('test'),
        differentSchema({ properties: { query: { type: 'string', minLength: 1, maxLength: 1 } } }),
      ),
    rejects('input'),
  )
  for (const invalid of [
    { method: 'GET' },
    { offer: { label: 'Paid' } },
    { input: { ...info.input, bodyType: 'form' } },
    { price: { type: 'PER_CALL', currency: 'USD', amount: 0 } },
    { input: undefined },
  ]) {
    assert.throws(() => bindSchema(query('test'), { ...info, ...invalid }), rejects('unverified'))
  }
  const post = parseLookup({ slug: 'reddit-post-analyzer', value: '1xvtz0z' })
  const reddit = readRun(
    complete(post.slug, { title: 'Example', likes: -2, upvoteRatio: 0.33, postedAt: '2026-01-01' }),
    post,
  )
  assert.deepEqual(reddit.rows[0]?.metrics, { Score: -2, 'Upvote ratio (%)': 33 })
  assert.equal(reddit.rows[0]?.published, '2026-01-01')
  const lookup = parseLookup({ slug: 'reddit-search', value: 'sample' })
  const partial = readRun(
    complete('reddit-search', {
      posts: [
        {
          title: 'Short result',
          id: 't3_1xvtz0z',
          text: null,
          author: null,
          postedAt: null,
          likes: null,
          comments: 0,
          subreddit: 'design',
        },
      ],
    }),
    lookup,
  ).rows[0]!
  assert.equal(missingPostId(partial), '1xvtz0z')
  assert.equal(redditPostId('https://www.reddit.com/r/design/comments/AbcDEF/topic/'), 'abcdef')
  assert.equal(redditPostId('https://www.reddit.com.invalid/comments/abcdef/'), undefined)
  assert.equal(redditPostId('https://www.reddit.com/user/abcdef/'), undefined)
  assert.deepEqual(partial.metrics, { Comments: 0 })
  const full = readRun(
    complete(post.slug, {
      id: 't3_1xvtz0z',
      title: 'Post title',
      author: 'tester',
      text: '<b>Description</b>',
      comments: 28,
      likes: 12,
      postedAt: '2026-12-01',
    }),
    post,
  ).rows[0]!
  assert.throws(
    () => readRun(complete(post.slug, { id: 't3_another', title: 'Wrong post' }), post),
    rejects('provider'),
  )
  const enriched = fillPost(partial, full)
  assert.equal(enriched.title, partial.title)
  assert.equal(enriched.creator, 'tester')
  assert.equal(enriched.text, 'Description')
  assert.deepEqual(enriched.metrics, { Score: 12, Comments: 0 })
  assert.equal(missingPostId(enriched), undefined)
  assert.match(asCsv([enriched]), /Description/)
  assert.equal(
    fillPost(partial, { ...full, url: 'https://www.reddit.com/comments/different/' }),
    partial,
  )
  assert.throws(
    () =>
      readRun(
        complete(post.slug, {
          title: 'Mismatch',
          url: 'https://www.reddit.com/comments/different/',
        }),
        post,
      ),
    rejects('provider'),
  )
  assert.deepEqual(
    readRun(
      {
        ...complete(search, null),
        providerResponse: { httpStatus: 404, error: { message: 'private' } },
      },
      query('test'),
    ).rows,
    [],
  )
  const malicious = readRun(
    complete(search, [
      {
        title: '<img src=x>test',
        url: 'https://www.youtube.com/redirect?q=example',
        secret: 'forbidden',
      },
    ]),
    query('query'),
  )
  assert.equal(malicious.rows[0]?.url, undefined)
  assert.equal(malicious.rows[0]?.title, 'test')
  assert.doesNotMatch(JSON.stringify(malicious), /forbidden/)
  assert.equal(readRun(complete(search, []), query('test')).rows.length, 0)
  assert.throws(() =>
    readRun({ ...complete(search, []), billing: { actualCost: { value: 2 } } }, query('test')),
  )
  assert.throws(() => readRun(complete(search, [{}]), query('test')))
  assert.throws(() => readRun(complete(search, new Array(101).fill({ title: 'a' })), query('test')))
  assert.match(asCsv([{ text: ' =2+2', metrics: {} }]), /"' =2\+2"/)
  await assert.rejects(boundedJson(new Response('x'.repeat(200)), 64))
  assert.deepEqual(limits(), { hour: 45, day: 180, all: 300 })
  env.MONID_HOURLY_LIMIT = '500'
  assert.equal(limits().hour, 50)
  delete env.MONID_HOURLY_LIMIT
  assert.equal(lifetime('transcript'), 604800)
  assert.equal(lifetime('search'), 1800)
  for (const slug of slugs) {
    assert.ok(executionMs(slug) + inspectionMs < joinMs(slug))
    assert.ok(joinMs(slug) + 10000 < maxDuration * 1000)
    assert.ok(minimumRemainingSeconds(slug) * 1000 >= executionMs(slug) + 5000)
    assert.ok(ownerSeconds * 1000 > inspectionMs + minimumRemainingSeconds(slug) * 1000 + 5000)
  }
  await assert.rejects(execute(query('redis offline'), user()), rejects('offline'))
  assert.equal((await POST(request({}, { 'sec-fetch-site': 'cross-site' }))).status, 403)
  assert.equal((await POST(request({ slug: search, value: 'x'.repeat(5000) }))).status, 400)
  assert.equal((await admin(request({ disabled: true }))).status, 401)
  assert.equal(
    (await POST(request({ slug: search, value: 'foo' }, { 'user-agent': 'curl/8.0' }))).status,
    403,
  )
  env.MONID_ENABLED = 'false'
  assert.equal((await POST(request({ slug: search, value: 'test' }))).status, 503)
  env.MONID_ENABLED = 'true'
  for (const file of ['catalog.ts', 'export.ts']) {
    const text = readFileSync('lib/kits/social-media/' + file, 'utf8')
    assert.doesNotMatch(text, /MONID_API_KEY|api\.monid\.ai|lib\/server/)
  }
  console.log(
    '17 mocked contracts, validation, redaction, free pricing, export safety, bot/admin guards and Redis outage passed',
  )
}

async function integration() {
  // The only Redis we ever touch is this test process's private Unix socket.
  const dir = mkdtempSync(join(tmpdir(), 'mh-'))
  const socket = join(dir, 'redis.sock')
  const server = spawn(
    'redis-server',
    [
      '--dir',
      dir,
      '--save',
      '',
      '--appendonly',
      'no',
      '--port',
      '0',
      '--unixsocket',
      socket,
      '--unixsocketperm',
      '700',
    ],
    { stdio: 'ignore' },
  )
  const cli = async (...cmd: string[]) =>
    JSON.parse((await promisify(execFile)('redis-cli', ['-s', socket, '--json', ...cmd])).stdout)
  let redisError: unknown
  server.on('error', (err) => (redisError = err))
  try {
    for (let i = 0; i < 100 && !existsSync(socket) && !redisError; i++) await wait(25)
    if (redisError) throw redisError
    assert.equal(await cli('PING'), 'PONG')
    let runs = 0,
      inspections = 0,
      mode = 'ok'
    const reset = async () => {
      await cli('FLUSHDB')
      runs = inspections = 0
      mode = 'ok'
    }
    globalThis.fetch = async (url, init) => {
      if (url === 'https://redis.invalid/pipeline') {
        if (mode === 'lost') return new Response('', { status: 503 })
        const [command] = JSON.parse(String(init?.body))
        return Response.json([{ result: await cli(...command) }])
      }
      assert.equal(init?.redirect, 'error')
      assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer ' + key)
      const body = JSON.parse(String(init?.body))
      assert.equal(body.provider, 'sft')
      const target =
        mode === 'post-detail'
          ? 'reddit-post-analyzer'
          : mode === 'slow-reddit' || mode === 'partial-reddit'
            ? 'reddit-search'
            : search
      assert.equal(body.endpoint, endpoints[target])
      if (url === 'https://api.monid.ai/v1/inspect') {
        inspections++
        if (mode === 'kill') await switchOff(true)
        if (mode === 'interrupt') mode = 'lost'
        return Response.json({
          ...metadata(target),
          price: mode === 'paid' ? { ...price, amount: { value: 1, currency: 'USD' } } : price,
        })
      }
      assert.equal(url, 'https://api.monid.ai/v1/run')
      if (mode === 'post-detail') {
        assert.deepEqual(body.input, { body: { post: '1xvtz0z' } })
        runs++
        return Response.json(
          complete(target, {
            title: 'One post',
            author: 'tester',
            text: 'Public details',
            likes: 0,
            comments: 2,
            postedAt: '2026-12-01',
          }),
        )
      }
      assert.equal(typeof body.input.body.query, 'string')
      assert.deepEqual(body.input, { body: { query: body.input.body.query, limit: 10 } })
      runs++
      if (mode === 'partial-reddit')
        return Response.json(
          complete(target, {
            posts: [
              {
                id: '1xvtz0z',
                title: 'First',
                subreddit: 'design',
                text: null,
                likes: null,
                comments: null,
                postedAt: null,
              },
              { id: 'abcd123', title: 'Second', subreddit: 'art' },
            ],
          }),
        )
      if (mode === 'slow-reddit') {
        assert.ok(init?.signal)
        await wait(11000, undefined, { signal: init.signal })
        return Response.json(complete(target, { posts: [{ title: 'Delayed result' }] }))
      }
      await wait(35)
      if (mode === 'timeout') throw new DOMException('failed', 'TimeoutError')
      if (mode === 'failure') return new Response(key, { status: 500 })
      if (mode === 'quota') return new Response('', { status: 429 })
      return Response.json(complete(search, [{ title: mode === 'leak' ? key : 'Test', views: 1 }]))
    }
    const list = await Promise.all(
      Array.from({ length: 10 }, (_, i) => execute(query('same   query'), user(i))),
    )
    assert.equal(list.filter((r) => !r.cached).length, 1)
    assert.equal(runs, 1)
    assert.equal(inspections, 1)
    assert.equal((await execute(query('same query'), user())).cached, true)
    assert.ok((await status()).hits > 0)
    const [cacheKey] = await cli('KEYS', '*:result')
    const ttl = await cli('TTL', cacheKey)
    assert.ok(ttl > 1750 && ttl <= 1800)
    await cli('SET', cacheKey, 'tampered')
    await assert.rejects(execute(query('same query'), user()), rejects('offline'))
    assert.equal(runs, 1)
    await switchOff(true)
    await assert.rejects(execute(query('same query'), user()), rejects('disabled'))
    await switchOff(false)
    await reset()
    mode = 'slow-reddit'
    const reddit = parseLookup({ slug: 'reddit-search', value: 'sample topic' })
    const responses = await Promise.all([execute(reddit, user(1)), execute(reddit, user(2))])
    assert.equal(responses.filter((r) => r.cached).length, 1)
    assert.ok(responses.every((r) => r.result.rows[0]?.title === 'Delayed result'))
    assert.equal(runs, 1)
    assert.equal(inspections, 1)
    assert.equal((await status()).day, 1)
    await reset()
    mode = 'partial-reddit'
    const sparse = await execute(reddit, user())
    assert.equal(sparse.result.rows[0]?.text, undefined)
    assert.equal(runs, 1)
    mode = 'post-detail'
    const post = parseLookup({ slug: 'reddit-post-analyzer', value: '1xvtz0z' })
    await execute(post, user())
    mode = 'partial-reddit'
    const loaded = await execute(reddit, user())
    assert.equal(loaded.cached, true)
    assert.equal(loaded.result.rows[0]?.text, 'Public details')
    assert.equal(loaded.result.rows[0]?.metrics.Score, 0)
    assert.equal(loaded.result.rows[1]?.text, undefined)
    assert.equal(
      (await execute({ ...reddit, value: 'second query' }, user())).result.rows[0]?.text,
      'Public details',
    )
    env.MONID_TTL_METADATA = '0'
    assert.equal((await execute(reddit, user())).result.rows[0]?.text, undefined)
    delete env.MONID_TTL_METADATA
    const [postKey] = await cli('KEYS', '*' + lease(post).hash + ':result')
    await cli('SET', postKey, 'tampered')
    assert.equal((await execute(reddit, user())).result.rows[0]?.text, undefined)
    assert.equal(runs, 3)
    assert.equal(inspections, 3)
    assert.equal((await status()).day, 3)
    await reset()
    mode = 'interrupt'
    await assert.rejects(execute(query('interrupted'), user()), rejects('offline'))
    assert.equal(runs, 0)
    await reset()
    env.MONID_HOURLY_LIMIT = '2'
    const batch = await Promise.allSettled(
      Array.from({ length: 12 }, (_, i) => execute(query('different ' + i), user(i))),
    )
    assert.equal(batch.filter((x) => x.status === 'fulfilled').length, 2)
    assert.equal(runs, 2)
    const snapshot = await status()
    assert.equal(snapshot.hour, 2)
    assert.equal(snapshot.day, 2)
    assert.equal(snapshot.blocked, 10)
    const winner = batch.findIndex((x) => x.status === 'fulfilled')
    assert.equal((await execute(query('different ' + winner), user(88))).cached, true)
    delete env.MONID_HOURLY_LIMIT
    for (const cap of ['MONID_DAILY_LIMIT', 'MONID_ALL_FREE_DAILY_LIMIT']) {
      await reset()
      env[cap] = '1'
      await execute(query('first'), user())
      await assert.rejects(execute(query('second'), user()), rejects('quota'))
      assert.equal(runs, 1)
      delete env[cap]
    }
    await reset()
    const jobs = await Promise.allSettled(
      Array.from({ length: 7 }, (_, i) => execute(query('unique' + i), user(i))),
    )
    assert.ok(jobs.some((j) => j.status === 'rejected' && rejects('busy')(j.reason)))
    for (const target of ['device', 'user', 'ip']) {
      await reset()
      const cap = target === 'ip' ? 12 : 8
      for (let i = 0; i < cap; i++)
        await execute(query('rate ' + i), { ...user(i), [target]: 'shared' })
      if (target === 'ip') {
        // The minute window can roll during the loop. Verify the day cap independently.
        const actors = await cli('KEYS', '*personal:*')
        await cli('HSET', actors[0], 'ip:shared', '20')
      }
      await assert.rejects(
        execute(query('rate final'), { ...user(99), [target]: 'shared' }),
        rejects('rate'),
      )
    }
    for (const [test, code] of [
      ['paid', 'unverified'],
      ['timeout', 'timeout'],
      ['failure', 'provider'],
      ['leak', 'provider'],
      ['quota', 'quota'],
      ['kill', 'disabled'],
    ] as const) {
      await reset()
      mode = test
      await assert.rejects(execute(query('not cached'), user()), rejects(code))
      assert.equal(runs, ['paid', 'kill'].includes(test) ? 0 : 1)
      assert.equal((await cli('KEYS', '*:result')).length, 0)
      if (test === 'paid' || test === 'quota') assert.ok((await status()).breaker > 0)
    }
    await reset()
    mode = 'failure'
    for (let i = 0; i < 3; i++)
      await assert.rejects(execute(query('errors'), user()), rejects('provider'))
    await assert.rejects(execute(query('errors'), user()), rejects('busy'))
    assert.equal(runs, 3)
    await reset()
    const response = await POST(request({ slug: search, value: 'lookup' }))
    assert.equal(response.status, 200)
    assert.doesNotMatch(await response.text(), new RegExp(key))
    assert.equal((await status()).platforms.YouTube, 1)
    console.log(
      'Redis Lua passed concurrent quotas, deduplication, cache hits, per-actor limits, timeouts, failures, price changes, breaker, kill switch and route',
    )
  } finally {
    server.kill('SIGTERM')
    for (let i = 0; i < 60 && existsSync(socket); i++) await wait(25)
    if (!existsSync(socket)) rmdirSync(dir)
  }
}
async function main() {
  const original = globalThis.fetch
  globalThis.fetch = async () => {
    throw Error('No network in unit tests')
  }
  try {
    await contracts()
    if (env.MONID_TEST_REDIS === '1') await integration()
    else console.log('Set MONID_TEST_REDIS=1 with Redis 7 binaries to include live Lua tests.')
  } finally {
    globalThis.fetch = original
  }
}
main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
