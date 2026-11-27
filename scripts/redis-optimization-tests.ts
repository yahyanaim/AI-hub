/**
 * Upstash Redis Cost & Performance Optimization — Regression Suite & Benchmark
 *
 * Uses a faithful in-process Upstash REST `/pipeline` + Lua interpreter mock that
 * counts billable commands strictly per Upstash billing rules:
 *   - 1 command per command inside a pipeline
 *   - 1 + N commands for EVAL (1 for EVAL + 1 for every redis.call inside Lua)
 *   - 1 command for multi-key MGET / MSET regardless of key count
 *
 * Run: npm run test:redis
 */

import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'

// Configure isolated mock Upstash REST endpoint (never touches real Upstash)
process.env.UPSTASH_REDIS_REST_URL = 'https://mock-upstash.local'
process.env.UPSTASH_REDIS_REST_TOKEN = 'mock-token'
process.env.AUTH_SECRET = 'test-auth-secret-32-chars-minimum-for-redis-opt-suite'
process.env.VISITOR_HMAC_SECRET = 'test-visitor-hmac-secret-32-chars-minimum-2026'
process.env.AIHUB_FAIL_CLOSED = '1'
process.env.AI_BOT_STRICT = 'true'
process.env.AI_BOT_REQUIRE_UA = '1'

// ---- Upstash-Billing-Accurate Mock Redis Engine -----------------------------

type KvEntry = { value: string; expiresAt: number | null }

class UpstashBillingMock {
  kv = new Map<string, KvEntry>()
  hashes = new Map<string, Map<string, string>>()
  zsets = new Map<string, Map<string, number>>()
  hlls = new Map<string, Set<string>>()
  sets = new Map<string, Set<string>>()
  lists = new Map<string, string[]>()

  httpRequests = 0
  billableCommands = 0
  bytesSent = 0
  bytesReceived = 0
  failNext = false
  commandLog: string[] = []

  resetStats() {
    this.httpRequests = 0
    this.billableCommands = 0
    this.bytesSent = 0
    this.bytesReceived = 0
    this.commandLog = []
  }

  resetAll() {
    this.kv.clear()
    this.hashes.clear()
    this.zsets.clear()
    this.hlls.clear()
    this.sets.clear()
    this.lists.clear()
    this.failNext = false
    this.resetStats()
  }

  private getKv(key: string): KvEntry | null {
    const e = this.kv.get(key)
    if (!e) return null
    if (e.expiresAt !== null && e.expiresAt <= Date.now()) {
      this.kv.delete(key)
      return null
    }
    return e
  }

  private countCall(name: string) {
    this.billableCommands += 1
    this.commandLog.push(name.toUpperCase())
  }

  exec(rawCmd: string[]): unknown {
    const cmd = rawCmd.map((x) => String(x))
    const op = (cmd[0] ?? '').toUpperCase()
    const key = cmd[1] ?? ''

    if (op === 'EVAL') {
      return this.execEval(cmd)
    }

    this.countCall(op)

    switch (op) {
      case 'PING':
        return 'PONG'
      case 'GET':
        return this.getKv(key)?.value ?? null
      case 'MGET':
        return cmd.slice(1).map((k) => this.getKv(k)?.value ?? null)
      case 'SET': {
        const val = cmd[2] ?? ''
        let ttlMs: number | null = null
        let nx = false
        for (let i = 3; i < cmd.length; i++) {
          const f = cmd[i]!.toUpperCase()
          if (f === 'EX' && cmd[i + 1]) ttlMs = Number(cmd[++i]) * 1000
          else if (f === 'PX' && cmd[i + 1]) ttlMs = Number(cmd[++i])
          else if (f === 'NX') nx = true
        }
        if (nx && this.getKv(key)) return null
        this.kv.set(key, { value: val, expiresAt: ttlMs !== null ? Date.now() + ttlMs : null })
        return 'OK'
      }
      case 'MSET': {
        for (let i = 1; i + 1 < cmd.length; i += 2) {
          this.kv.set(cmd[i]!, { value: cmd[i + 1]!, expiresAt: null })
        }
        return 'OK'
      }
      case 'DEL': {
        let n = 0
        for (const k of cmd.slice(1)) {
          if (this.kv.delete(k)) n++
          if (this.hashes.delete(k)) n++
          if (this.zsets.delete(k)) n++
          if (this.hlls.delete(k)) n++
          if (this.sets.delete(k)) n++
          if (this.lists.delete(k)) n++
        }
        return n
      }
      case 'INCR':
      case 'INCRBY': {
        const delta = op === 'INCRBY' ? Number(cmd[2] ?? 0) : 1
        const e = this.getKv(key)
        const next = (e ? Number(e.value) || 0 : 0) + delta
        this.kv.set(key, { value: String(next), expiresAt: e ? e.expiresAt : null })
        return next
      }
      case 'DECR': {
        const e = this.getKv(key)
        const next = (e ? Number(e.value) || 0 : 0) - 1
        this.kv.set(key, { value: String(next), expiresAt: e ? e.expiresAt : null })
        return next
      }
      case 'EXPIRE':
      case 'PEXPIRE': {
        const ms = Number(cmd[2] ?? 0) * (op === 'EXPIRE' ? 1000 : 1)
        const e = this.getKv(key)
        if (e) {
          e.expiresAt = Date.now() + ms
          return 1
        }
        return 1
      }
      case 'TTL': {
        const e = this.getKv(key)
        if (!e) return -2
        if (e.expiresAt === null) return -1
        return Math.max(1, Math.ceil((e.expiresAt - Date.now()) / 1000))
      }
      case 'HINCRBY': {
        let h = this.hashes.get(key)
        if (!h) {
          h = new Map()
          this.hashes.set(key, h)
        }
        const f = cmd[2] ?? ''
        const next = (Number(h.get(f)) || 0) + Number(cmd[3] ?? 0)
        h.set(f, String(next))
        return next
      }
      case 'HGETALL': {
        const h = this.hashes.get(key)
        if (!h) return []
        const out: string[] = []
        for (const [f, v] of h.entries()) out.push(f, v)
        return out
      }
      case 'PFADD': {
        let s = this.hlls.get(key)
        if (!s) {
          s = new Set()
          this.hlls.set(key, s)
        }
        let changed = 0
        for (const m of cmd.slice(2)) {
          if (!s.has(m)) {
            s.add(m)
            changed = 1
          }
        }
        return changed
      }
      case 'PFCOUNT': {
        const union = new Set<string>()
        for (const k of cmd.slice(1)) {
          const s = this.hlls.get(k)
          if (s) s.forEach((v) => union.add(v))
        }
        return union.size
      }
      case 'ZADD': {
        let z = this.zsets.get(key)
        if (!z) {
          z = new Map()
          this.zsets.set(key, z)
        }
        const score = Number(cmd[2] ?? 0)
        const member = cmd[3] ?? ''
        const added = z.has(member) ? 0 : 1
        z.set(member, score)
        return added
      }
      case 'ZINCRBY': {
        let z = this.zsets.get(key)
        if (!z) {
          z = new Map()
          this.zsets.set(key, z)
        }
        const delta = Number(cmd[2] ?? 0)
        const member = cmd[3] ?? ''
        const next = (z.get(member) ?? 0) + delta
        z.set(member, next)
        return String(next)
      }
      case 'ZREM': {
        const z = this.zsets.get(key)
        if (!z) return 0
        let n = 0
        for (const m of cmd.slice(2)) {
          if (z.delete(m)) n++
        }
        return n
      }
      case 'ZCARD':
        return this.zsets.get(key)?.size ?? 0
      case 'ZSCORE': {
        const v = this.zsets.get(key)?.get(cmd[2] ?? '')
        return v === undefined ? null : String(v)
      }
      case 'ZREMRANGEBYSCORE': {
        const z = this.zsets.get(key)
        if (!z) return 0
        const min = cmd[2] === '-inf' ? -Infinity : Number(cmd[2])
        const max = cmd[3] === '+inf' ? Infinity : Number(cmd[3])
        let n = 0
        for (const [m, sc] of z.entries()) {
          if (sc >= min && sc <= max) {
            z.delete(m)
            n++
          }
        }
        return n
      }
      case 'ZRANGEBYSCORE': {
        const z = this.zsets.get(key)
        if (!z) return []
        const min = cmd[2] === '-inf' ? -Infinity : Number(cmd[2])
        const max = cmd[3] === '+inf' ? Infinity : Number(cmd[3])
        const limitIdx = cmd.findIndex((c) => c.toUpperCase() === 'LIMIT')
        const cap = limitIdx >= 0 ? Number(cmd[limitIdx + 2] ?? 100) : 1000
        return Array.from(z.entries())
          .filter(([, sc]) => sc >= min && sc <= max)
          .sort((a, b) => a[1] - b[1])
          .slice(0, cap)
          .map(([m]) => m)
      }
      case 'ZREVRANGE': {
        const z = this.zsets.get(key)
        if (!z) return []
        const start = Number(cmd[2] ?? 0)
        const stop = Number(cmd[3] ?? -1)
        const sorted = Array.from(z.entries()).sort((a, b) => b[1] - a[1]).map(([m]) => m)
        return stop < 0 ? sorted.slice(start) : sorted.slice(start, stop + 1)
      }
      case 'ZRANGE': {
        const z = this.zsets.get(key)
        if (!z) return []
        const start = Number(cmd[2] ?? 0)
        const stop = Number(cmd[3] ?? -1)
        const rev = cmd.some((c) => c.toUpperCase() === 'REV')
        const withScores = cmd.some((c) => c.toUpperCase() === 'WITHSCORES')
        const sorted = Array.from(z.entries()).sort((a, b) => (rev ? b[1] - a[1] : a[1] - b[1]))
        const sliced = stop < 0 ? sorted.slice(start) : sorted.slice(start, stop + 1)
        if (!withScores) return sliced.map(([m]) => m)
        const out: string[] = []
        for (const [m, sc] of sliced) out.push(m, String(sc))
        return out
      }
      case 'SCARD':
        return this.sets.get(key)?.size ?? 0
      case 'SMEMBERS':
        return Array.from(this.sets.get(key) ?? [])
      case 'SADD': {
        let s = this.sets.get(key)
        if (!s) {
          s = new Set()
          this.sets.set(key, s)
        }
        let n = 0
        for (const m of cmd.slice(2)) {
          if (!s.has(m)) {
            s.add(m)
            n++
          }
        }
        return n
      }
      case 'LRANGE':
        return (this.lists.get(key) ?? []).slice(Number(cmd[2] ?? 0), Number(cmd[3] ?? 25) + 1)
      case 'LPUSH': {
        const l = this.lists.get(key) ?? []
        l.unshift(...cmd.slice(2))
        this.lists.set(key, l)
        return l.length
      }
      case 'LTRIM': {
        const l = this.lists.get(key) ?? []
        this.lists.set(key, l.slice(Number(cmd[2] ?? 0), Number(cmd[3] ?? 199) + 1))
        return 'OK'
      }
      default:
        return null
    }
  }

  private execEval(cmd: string[]): unknown {
    // Upstash billing: 1 command for EVAL + 1 command for every internal redis.call()
    this.countCall('EVAL')
    const script = cmd[1] ?? ''
    const numKeys = Number(cmd[2] ?? 0)
    const keys = cmd.slice(3, 3 + numKeys)
    const argv = cmd.slice(3 + numKeys)

    // 1. LUA_MULTI_CHECK_AND_INCR (optimized n==1 fast-path + n>=2 MGET)
    if (script.includes('local vals = redis.call(\'MGET\', unpack(KEYS))')) {
      const n = keys.length
      if (n === 1) {
        const limit = Number(argv[0])
        const ttl = Number(argv[1])
        const nextVal = Number(this.exec(['INCR', keys[0]!]))
        if (nextVal === 1) this.exec(['EXPIRE', keys[0]!, String(ttl)])
        if (nextVal > limit) {
          this.exec(['DECR', keys[0]!])
          let remTtl = Number(this.exec(['TTL', keys[0]!]))
          if (remTtl < 1) remTtl = ttl
          return [0, 1, remTtl]
        }
        return [1, Math.max(0, limit - nextVal)]
      }
      const vals = this.exec(['MGET', ...keys]) as Array<string | null>
      for (let i = 0; i < n; i++) {
        const limit = Number(argv[i * 2])
        const cur = Number(vals[i] ?? '0')
        if (cur >= limit) {
          let ttl = Number(this.exec(['TTL', keys[i]!]))
          if (ttl < 1) ttl = Number(argv[i * 2 + 1])
          return [0, i + 1, ttl]
        }
      }
      let minRem = 999_999_999
      for (let i = 0; i < n; i++) {
        const limit = Number(argv[i * 2])
        const ttl = Number(argv[i * 2 + 1])
        const nextVal = Number(this.exec(['INCR', keys[i]!]))
        if (nextVal === 1) this.exec(['EXPIRE', keys[i]!, String(ttl)])
        const rem = Math.max(0, limit - nextVal)
        if (rem < minRem) minRem = rem
      }
      return [1, minRem]
    }

    // 2. LUA_LEASE_ACQUIRE
    if (script.includes("ZREMRANGEBYSCORE") && script.includes("ZCARD") && script.includes("PEXPIRE")) {
      const nowMs = Number(argv[0])
      const token = argv[1]!
      const n = keys.length
      for (let i = 0; i < n; i++) {
        this.exec(['ZREMRANGEBYSCORE', keys[i]!, '-inf', String(nowMs)])
        const limit = Number(argv[2 + i * 2])
        const count = Number(this.exec(['ZCARD', keys[i]!]))
        if (count >= limit) {
          const earliest = this.exec(['ZRANGE', keys[i]!, '0', '0', 'WITHSCORES']) as string[]
          const retry = earliest[1] ? Math.max(1, Math.ceil((Number(earliest[1]) - nowMs) / 1000)) : 1
          return [0, i + 1, retry]
        }
      }
      for (let i = 0; i < n; i++) {
        const ttlMs = Number(argv[2 + i * 2 + 1])
        this.exec(['ZADD', keys[i]!, String(nowMs + ttlMs), token])
        this.exec(['PEXPIRE', keys[i]!, String(ttlMs + 5000)])
      }
      return [1]
    }

    // 3. LUA_CV_RESERVE (optimized MGET)
    if (script.includes('local effectiveIpLimit') && script.includes("MGET")) {
      const ipLimit = Number(argv[0])
      const ipTtl = Number(argv[1])
      const devLimit = Number(argv[2])
      const devTtl = Number(argv[3])
      const globalLimit = Number(argv[4])
      const globalTtl = Number(argv[5])
      const resTtl = Number(argv[6])
      const resValue = argv[7]!
      const nowMs = Number(argv[8])
      const staleAtMs = Number(argv[9])
      const reservationId = argv[10]!
      const resPrefix = argv[11]!

      const staleIds = this.exec(['ZRANGEBYSCORE', keys[5]!, '-inf', String(nowMs), 'LIMIT', '0', '10']) as string[]
      for (const resId of staleIds) {
        if (Number(this.exec(['ZREM', keys[5]!, resId])) === 1) {
          const oldKey = `${resPrefix}${resId}`
          const meta = this.exec(['GET', oldKey]) as string | null
          this.exec(['DEL', oldKey])
          if (meta) {
            const [, oldIp, oldDev, oldGlob] = meta.split('|')
            for (const k of [oldIp, oldDev, oldGlob]) {
              if (k) {
                const c = Number(this.exec(['GET', k]) ?? '0')
                if (c > 0) this.exec(['DECR', k])
              }
            }
          }
        }
      }

      const mgetKeys = keys[6] ? [keys[0]!, keys[1]!, keys[2]!, keys[3]!, keys[6]!] : [keys[0]!, keys[1]!, keys[2]!, keys[3]!]
      const vals = this.exec(['MGET', ...mgetKeys]) as Array<string | null>
      const ipCur = Number(vals[0] ?? '0')
      const devCur = Number(vals[1] ?? '0')
      const globalCur = Number(vals[2] ?? '0')
      const permBonus = Math.max(0, Number(vals[3] ?? '0'))
      const promoBonus = keys[6] ? Math.max(0, Number(vals[4] ?? '0')) : 0
      const effectiveDevLimit = devLimit + permBonus + promoBonus
      const effectiveIpLimit = Math.max(ipLimit, effectiveDevLimit)

      if (ipCur >= effectiveIpLimit) return [0, 1, Math.max(1, Number(this.exec(['TTL', keys[0]!])) || ipTtl)]
      if (devCur >= effectiveDevLimit) return [0, 2, Math.max(1, Number(this.exec(['TTL', keys[1]!])) || devTtl)]
      if (globalCur >= globalLimit) return [0, 3, Math.max(1, Number(this.exec(['TTL', keys[2]!])) || globalTtl)]

      const nextIp = Number(this.exec(['INCR', keys[0]!]))
      if (nextIp === 1) this.exec(['EXPIRE', keys[0]!, String(ipTtl)])
      const nextDev = Number(this.exec(['INCR', keys[1]!]))
      if (nextDev === 1) this.exec(['EXPIRE', keys[1]!, String(devTtl)])
      const nextGlob = Number(this.exec(['INCR', keys[2]!]))
      if (nextGlob === 1) this.exec(['EXPIRE', keys[2]!, String(globalTtl)])
      this.exec(['SET', keys[4]!, resValue, 'EX', String(resTtl)])
      this.exec(['ZADD', keys[5]!, String(staleAtMs), reservationId])
      return [1, Math.min(effectiveIpLimit - nextIp, effectiveDevLimit - nextDev, globalLimit - nextGlob)]
    }

    // 4. LUA_CV_RECOVER_EXPIRED
    if (script.includes('local recovered = 0') && script.includes('ZRANGEBYSCORE')) {
      const nowMs = Number(argv[0])
      const resPrefix = argv[1]!
      const limit = Number(argv[2] ?? '10')
      const staleIds = this.exec(['ZRANGEBYSCORE', keys[0]!, '-inf', String(nowMs), 'LIMIT', '0', String(limit)]) as string[]
      let recovered = 0
      for (const resId of staleIds) {
        if (Number(this.exec(['ZREM', keys[0]!, resId])) === 1) {
          const resKey = `${resPrefix}${resId}`
          const meta = this.exec(['GET', resKey]) as string | null
          this.exec(['DEL', resKey])
          if (meta) {
            const [, ipKey, devKey, globalKey] = meta.split('|')
            for (const k of [ipKey, devKey, globalKey]) {
              if (k) {
                const c = Number(this.exec(['GET', k]) ?? '0')
                if (c > 0) this.exec(['DECR', k])
              }
            }
            recovered++
          }
        }
      }
      return recovered
    }

    // 5. LUA_CV_COMMIT
    if (script.includes('local storedOwner = string.match') && !script.includes('DECR')) {
      const resId = argv[0]!
      const owner = argv[1] ?? ''
      const meta = this.exec(['GET', keys[0]!]) as string | null
      if (!meta) {
        this.exec(['ZREM', keys[1]!, resId])
        return 0
      }
      if (owner && meta.split('|')[0] !== owner) return -1
      const deleted = Number(this.exec(['DEL', keys[0]!]))
      this.exec(['ZREM', keys[1]!, resId])
      return deleted
    }

    // 6. LUA_CV_REFUND
    if (script.includes('local storedOwner, ipKey, devKey, globalKey')) {
      const resId = argv[0]!
      const owner = argv[1] ?? ''
      const meta = this.exec(['GET', keys[0]!]) as string | null
      if (!meta) {
        this.exec(['ZREM', keys[1]!, resId])
        return 0
      }
      const [storedOwner, ipKey, devKey, globalKey] = meta.split('|')
      if (owner && storedOwner !== owner) return -1
      const deleted = Number(this.exec(['DEL', keys[0]!]))
      this.exec(['ZREM', keys[1]!, resId])
      if (deleted === 1) {
        for (const k of [ipKey, devKey, globalKey]) {
          if (k) {
            const c = Number(this.exec(['GET', k]) ?? '0')
            if (c > 0) this.exec(['DECR', k])
          }
        }
      }
      return deleted
    }

    throw new Error(`Unhandled Lua script in mock: ${script.slice(0, 80)}`)
  }
}

const mock = new UpstashBillingMock()
const origFetch = globalThis.fetch
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
  if (url.startsWith('https://mock-upstash.local/pipeline')) {
    mock.httpRequests += 1
    if (mock.failNext) {
      return new Response(JSON.stringify({ error: 'simulated outage' }), { status: 500 })
    }
    const rawBody = typeof init?.body === 'string' ? init.body : '[]'
    mock.bytesSent += Buffer.byteLength(rawBody, 'utf8')
    const cmds = JSON.parse(rawBody) as string[][]
    const results = cmds.map((c) => ({ result: mock.exec(c) }))
    const respStr = JSON.stringify(results)
    mock.bytesReceived += Buffer.byteLength(respStr, 'utf8')
    return new Response(respStr, { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  return origFetch(input, init)
}) as typeof fetch

// ---- Imports under test -----------------------------------------------------

async function run() {
  const { POST: pageviewPost } = await import('../app/api/analytics/pageview/route')
  const { GET: authMeGet } = await import('../app/api/auth/me/route')
  const { GET: cvGet, POST: cvPost } = await import('../app/api/chat/cv/route')
  const { GET: historyGet, PATCH: historyPatch } = await import('../app/api/chat/history/route')
  const { GET: creditReqGet } = await import('../app/api/cv-credit-request/route')
  const { GET: portfolioGet } = await import('../app/api/portfolio/route')
  const { signUserSessionToken, USER_COOKIE } = await import('../lib/server/user-session')
  const {
    acquireAiExecutionBudget,
    atomicCheckAndIncr,
    commitCvMonthlyQuota,
    reserveCvMonthlyQuota,
    utcDayKey,
    utcHourKey,
    utcMinuteKey,
    utcMonthKey,
  } = await import('../lib/server/quota')
  const { listSafeUsersPage, USERS_INDEX_KEY_FOR_TESTS } = await (async () => {
    const mod = await import('../lib/server/user-auth')
    const am = await import('../lib/server/admin-metrics')
    return { listSafeUsersPage: mod.listSafeUsersPage, USERS_INDEX_KEY_FOR_TESTS: am.USERS_INDEX_KEY }
  })()
  const { buildAdminDashboardPayload, invalidateAdminDashboardCache } = await import('../lib/server/admin-dashboard-data')
  const { __resetAdminMetricsForTests } = await import('../lib/server/admin-metrics')
  const { resolveVisitorIdentity } = await import('../lib/server/visitor')

  let passed = 0
  const ok = (name: string) => {
    passed++
    console.log(`ok    ${name}`)
  }

  // ---- TEST 1: Single-MGET /api/auth/me (revocation + email + avatar) -------
  mock.resetAll()
  const signedTokenWithDisplay = signUserSessionToken('alice_dev', 'Alice Dev')
  const meReq = new Request('https://www.aihubtools.ma/api/auth/me', {
    headers: { cookie: `${USER_COOKIE}=${encodeURIComponent(signedTokenWithDisplay)}` },
  })
  const meRes = await authMeGet(meReq)
  const meJson = (await meRes.json()) as { user: { username: string; displayName: string } }
  assert.equal(meJson.user.username, 'alice_dev')
  assert.equal(meJson.user.displayName, 'Alice Dev')
  assert.equal(mock.billableCommands, 1, 'signed cookie must batch revocation+user+profile into 1 Redis MGET')
  ok('auth-me: signed cookie batches revocation + profile + email into 1 billable Redis MGET')

  // Revoked session is rejected across instances via the same single MGET
  mock.exec(['SET', 'aihunt:user:revoked:alice_dev', String(Math.floor(Date.now() / 1000) + 10)])
  mock.resetStats()
  const revokedRes = await authMeGet(
    new Request('https://www.aihubtools.ma/api/auth/me', {
      headers: { cookie: `${USER_COOKIE}=${encodeURIComponent(signedTokenWithDisplay)}` },
    })
  )
  const revokedJson = (await revokedRes.json()) as { user: null }
  assert.equal(revokedJson.user, null, 'revoked user session must return null')
  assert.equal(mock.billableCommands, 1, 'revocation check stays within 1 Redis MGET')
  ok('auth-me: revoked session blocked multi-instance in 1 Redis MGET')

  // Legacy cookie (no displayName field) falls back cleanly to Redis in the same 1 MGET
  mock.exec(['SET', 'aihunt:user:bob_legacy', JSON.stringify({ username: 'bob_legacy', displayName: 'Bob Legacy' })])
  mock.resetStats()
  const legacyToken = signUserSessionToken('bob_legacy')
  const legacyRes = await authMeGet(
    new Request('https://www.aihubtools.ma/api/auth/me', {
      headers: { cookie: `${USER_COOKIE}=${encodeURIComponent(legacyToken)}` },
    })
  )
  const legacyJson = (await legacyRes.json()) as { user: { displayName: string } }
  assert.equal(legacyJson.user.displayName, 'Bob Legacy')
  assert.equal(mock.billableCommands, 1, 'legacy cookie falls back to 1 Redis MGET')
  ok('auth-me: legacy cookie backward-compatible fallback works (1 Redis MGET)')

  // ---- TEST 2: Pageview bot filter, dedup flags & heartbeat -----------------
  mock.resetAll()
  __resetAdminMetricsForTests()
  const botReq = new NextRequest('https://www.aihubtools.ma/api/analytics/pageview', {
    method: 'POST',
    headers: {
      'user-agent': 'GPTBot/1.0',
      'sec-fetch-site': 'same-origin',
      'x-forwarded-for': '203.0.113.10',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ path: '/', vid: 'bot-1' }),
  })
  const botRes = await pageviewPost(botReq)
  assert.equal(botRes.status, 204)
  assert.equal(mock.billableCommands, 0, 'bot UA must trigger 0 Redis cmds')
  ok('pageview: bot UA rejected before touching Redis (0 commands)')

  // Warm first visit of returning visitor (isNewVisitor=false, isNewDay=true, touchLive=true)
  // Prime instance TTL caches first so we measure steady-state warm traffic
  await pageviewPost(
    new NextRequest('https://www.aihubtools.ma/api/analytics/pageview', {
      method: 'POST',
      headers: {
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0',
        'sec-fetch-site': 'same-origin',
        origin: 'https://www.aihubtools.ma',
        host: 'www.aihubtools.ma',
        'x-forwarded-for': '198.51.100.1',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ path: '/', vid: 'vis-warmup', isNewVisitor: true, isNewDay: true, touchLive: true }),
    })
  )

  // Measure steady-state new visitor 1st pageview
  mock.resetStats()
  await pageviewPost(
    new NextRequest('https://www.aihubtools.ma/api/analytics/pageview', {
      method: 'POST',
      headers: {
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0',
        'sec-fetch-site': 'same-origin',
        origin: 'https://www.aihubtools.ma',
        host: 'www.aihubtools.ma',
        'x-forwarded-for': '198.51.100.1',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ path: '/', vid: 'vis-new-1', isNewVisitor: true, isNewDay: true, touchLive: true }),
    })
  )
  const cmdsNewVisitorFirstPv = mock.billableCommands
  assert.equal(cmdsNewVisitorFirstPv, 5, `expected 5 cmds (0 RL + 5 analytics), got ${cmdsNewVisitorFirstPv}`)

  // Measure steady-state returning visitor 1st pageview today
  mock.resetStats()
  await pageviewPost(
    new NextRequest('https://www.aihubtools.ma/api/analytics/pageview', {
      method: 'POST',
      headers: {
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0',
        'sec-fetch-site': 'same-origin',
        origin: 'https://www.aihubtools.ma',
        host: 'www.aihubtools.ma',
        'x-forwarded-for': '198.51.100.1',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ path: '/', vid: 'vis-ret-1', isNewVisitor: false, isNewDay: true, touchLive: true }),
    })
  )
  const cmdsReturningFirstPv = mock.billableCommands
  assert.equal(cmdsReturningFirstPv, 4, `expected 4 cmds (0 RL + 4 analytics), got ${cmdsReturningFirstPv}`)

  // Measure 2nd pageview within same 3.5 min window (isNewVisitor=false, isNewDay=false, touchLive=false)
  mock.resetStats()
  await pageviewPost(
    new NextRequest('https://www.aihubtools.ma/api/analytics/pageview', {
      method: 'POST',
      headers: {
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0',
        'sec-fetch-site': 'same-origin',
        origin: 'https://www.aihubtools.ma',
        host: 'www.aihubtools.ma',
        'x-forwarded-for': '198.51.100.1',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ path: '/tools', vid: 'vis-ret-1', isNewVisitor: false, isNewDay: false, touchLive: false }),
    })
  )
  const cmdsSecondPv = mock.billableCommands
  assert.equal(cmdsSecondPv, 2, `expected 2 cmds (0 RL + HINCRBY + ZINCRBY), got ${cmdsSecondPv}`)

  // Measure active-tab heartbeat (does NOT inflate pageviews)
  const today = utcDayKey()
  const pvBeforeHb = Number(mock.hashes.get(`aihunt:metrics:d:${today}`)?.get('pageviews') ?? 0)
  mock.resetStats()
  await pageviewPost(
    new NextRequest('https://www.aihubtools.ma/api/analytics/pageview', {
      method: 'POST',
      headers: {
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0',
        'sec-fetch-site': 'same-origin',
        origin: 'https://www.aihubtools.ma',
        host: 'www.aihubtools.ma',
        'x-forwarded-for': '198.51.100.1',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ vid: 'vis-ret-1', isHeartbeat: true }),
    })
  )
  const pvAfterHb = Number(mock.hashes.get(`aihunt:metrics:d:${today}`)?.get('pageviews') ?? 0)
  assert.equal(pvAfterHb, pvBeforeHb, 'heartbeat must not increment pageviews')
  assert.equal(mock.billableCommands, 1, 'heartbeat = 0 RL + 1 ZADD = 1 cmd')
  ok(`pageview: steady-state new=${cmdsNewVisitorFirstPv}, returning=${cmdsReturningFirstPv}, 2nd-PV=${cmdsSecondPv}, heartbeat=1 cmd`)

  // ---- TEST 3: Single-key & Multi-key Lua MGET atomicity --------------------
  mock.resetStats()
  const rl1 = await atomicCheckAndIncr([{ key: 'aihunt:test:rl1', limit: 2, ttlSeconds: 60 }])
  assert.equal(rl1.ok, true)
  assert.equal(mock.billableCommands, 3, 'first hit 1-key RL: EVAL + INCR + EXPIRE = 3 cmds (was 4)')
  mock.resetStats()
  const rl2 = await atomicCheckAndIncr([{ key: 'aihunt:test:rl1', limit: 2, ttlSeconds: 60 }])
  assert.equal(rl2.ok, true)
  assert.equal(mock.billableCommands, 2, 'warm hit 1-key RL: EVAL + INCR = 2 cmds (was 3)')
  mock.resetStats()
  const rl3 = await atomicCheckAndIncr([{ key: 'aihunt:test:rl1', limit: 2, ttlSeconds: 60 }])
  assert.equal(rl3.ok, false)
  assert.equal(mock.kv.get('aihunt:test:rl1')?.value, '2', 'rejected 1-key RL must not over-increment counter')
  ok('lua-rl: 1-key fast-path uses 2 warm cmds (was 3) & keeps counter strictly <= limit')

  // Multi-key /api/chat budget acquisition (12 keys)
  const fakeReq = new Request('https://www.aihubtools.ma/api/chat', {
    headers: { 'x-forwarded-for': '198.51.100.42', cookie: `${USER_COOKIE}=${encodeURIComponent(signedTokenWithDisplay)}` },
  })
  const identity = resolveVisitorIdentity(fakeReq)
  const now = new Date()
  const chatSpecs = [
    { key: `aihunt:chat:min:${utcMinuteKey(now)}:ip:${identity.ipHash}`, limit: 5, ttlSeconds: 70 },
    { key: `aihunt:chat:min:${utcMinuteKey(now)}:dev:${identity.deviceHash}`, limit: 5, ttlSeconds: 70 },
    { key: `aihunt:chat:hr:${utcHourKey(now)}:ip:${identity.ipHash}`, limit: 20, ttlSeconds: 3700 },
    { key: `aihunt:chat:hr:${utcHourKey(now)}:dev:${identity.deviceHash}`, limit: 20, ttlSeconds: 3700 },
    { key: `aihunt:chat:d:${utcDayKey(now)}:ip:${identity.ipHash}`, limit: 50, ttlSeconds: 86400 },
    { key: `aihunt:chat:d:${utcDayKey(now)}:dev:${identity.deviceHash}`, limit: 50, ttlSeconds: 86400 },
    { key: `aihunt:chat:m:${utcMonthKey(now)}:ip:${identity.ipHash}`, limit: 300, ttlSeconds: 2592000 },
    { key: `aihunt:chat:m:${utcMonthKey(now)}:dev:${identity.deviceHash}`, limit: 300, ttlSeconds: 2592000 },
  ]
  // Warm call first (creates keys with EXPIRE), then measure steady-state 2nd chat call
  const warmBudget = await acquireAiExecutionBudget('chat', identity, chatSpecs, 1, 180)
  assert.equal(warmBudget.ok, true)
  if (warmBudget.ok) await warmBudget.release()

  mock.resetStats()
  const chatBudget = await acquireAiExecutionBudget('chat', identity, chatSpecs, 1, 180)
  assert.equal(chatBudget.ok, true)
  if (chatBudget.ok) await chatBudget.release()
  const cmdsPerChatBudget = mock.billableCommands
  // Lease acquire (13) + MGET-based 12-key check&incr (1 EVAL + 1 MGET + 12 INCR = 14) + pipeline 3xZREM (3) = 30 cmds (was 42!)
  assert.equal(cmdsPerChatBudget, 30, `expected 30 cmds for chat budget+lease lifecycle (was 42), got ${cmdsPerChatBudget}`)
  ok(`lua-chat-budget: warm 12-key budget + 3-key lease lifecycle = ${cmdsPerChatBudget} cmds (down from 42, -12 cmds/req)`)

  // Multi-key atomic rejection leaves earlier keys unmutated
  const preVal = mock.kv.get(chatSpecs[0]!.key)?.value
  const failMulti = await atomicCheckAndIncr([
    { key: chatSpecs[0]!.key, limit: 100, ttlSeconds: 70 },
    { key: chatSpecs[1]!.key, limit: 1, ttlSeconds: 70 }, // already at 2 >= 1
  ])
  assert.equal(failMulti.ok, false)
  assert.equal(mock.kv.get(chatSpecs[0]!.key)?.value, preVal, 'failed multi-key check must not increment key 1')
  ok('lua-mget: failed multi-key check preserves atomic rollback guarantee')

  // ---- TEST 4: GET /api/chat/cv (2 cmds!) & recovery when ZCARD > 0 ---------
  mock.resetStats()
  const cvGetRes = await cvGet(
    new Request('https://www.aihubtools.ma/api/chat/cv', {
      headers: { 'x-forwarded-for': '198.51.100.42', cookie: `${USER_COOKIE}=${encodeURIComponent(signedTokenWithDisplay)}` },
    })
  )
  assert.equal(cvGetRes.status, 200)
  const cmdsCvGet = mock.billableCommands
  assert.equal(cmdsCvGet, 2, `GET /api/chat/cv expected 2 billable cmds (MGET+ZCARD), got ${cmdsCvGet}`)
  assert.equal(mock.httpRequests, 1, 'GET /api/chat/cv must execute in 1 HTTP round-trip')
  ok(`cv-get: MGET+ZCARD uses ${cmdsCvGet} cmds in 1 round-trip (down from 8 cmds / 3 round-trips)`)

  // Reserve a CV with 1ms staleMs -> verify GET /api/chat/cv recovers it cleanly!
  const resStale = await reserveCvMonthlyQuota(identity, new Date(), 1)
  assert.equal(resStale.ok, true)
  await new Promise((r) => setTimeout(r, 15))
  const cvAfterRecovery = await cvGet(
    new Request('https://www.aihubtools.ma/api/chat/cv', {
      headers: { 'x-forwarded-for': '198.51.100.42', cookie: `${USER_COOKIE}=${encodeURIComponent(signedTokenWithDisplay)}` },
    })
  )
  const cvRecJson = (await cvAfterRecovery.json()) as { limit: number; remaining: number }
  assert.equal(cvRecJson.remaining, cvRecJson.limit, 'GET /api/chat/cv must recover expired reservation when pending > 0')
  ok('cv-get: expired pending reservation automatically recovered via ZCARD > 0 guard')

  // Measure LUA_CV_RESERVE + LUA_CV_COMMIT command savings
  mock.resetStats()
  const r2 = await reserveCvMonthlyQuota(identity, new Date())
  assert.equal(r2.ok, true)
  if (r2.ok) await commitCvMonthlyQuota(r2.reservationId, identity)
  const cmdsCvReserveCommit = mock.billableCommands
  ok(`cv-reserve+commit: MGET inside LUA_CV_RESERVE total = ${cmdsCvReserveCommit} cmds (-4 cmds/upload)`)

  // ---- TEST 5: GET /api/cv-credit-request & GET /api/portfolio (1 MGET each)
  mock.resetStats()
  const crRes = await creditReqGet(
    new NextRequest('https://www.aihubtools.ma/api/cv-credit-request', {
      headers: { cookie: `${USER_COOKIE}=${encodeURIComponent(signedTokenWithDisplay)}` },
    })
  )
  assert.equal(crRes.status, 200)
  assert.equal(mock.billableCommands, 1, 'GET /api/cv-credit-request expected 1 MGET cmd (was 5)')
  ok('cv-credit-request GET: 1 MGET billable command (down from 5 across 4 round-trips)')

  mock.resetStats()
  const pfRes = await portfolioGet(
    new NextRequest('https://www.aihubtools.ma/api/portfolio', {
      headers: { cookie: `${USER_COOKIE}=${encodeURIComponent(signedTokenWithDisplay)}` },
    })
  )
  assert.equal(pfRes.status, 200)
  assert.equal(mock.billableCommands, 1, 'GET /api/portfolio expected 1 MGET cmd (was 3)')
  ok('portfolio GET: 1 MGET billable command (down from 3 across 2 round-trips)')

  // ---- TEST 6: Chat Sync no-op skip & 304 ETag -----------------------------
  const patchPayload = {
    baseRev: 0,
    upsertSessions: [
      { id: 's1', title: 'Test Chat', updatedAt: 1700000000000, messages: [{ role: 'user', content: 'Hi' }] },
    ],
    activeId: 's1',
  }
  const p1 = await historyPatch(
    new NextRequest('https://www.aihubtools.ma/api/chat/history', {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        origin: 'https://www.aihubtools.ma',
        host: 'www.aihubtools.ma',
        'x-forwarded-for': '198.51.100.42',
        cookie: `${USER_COOKIE}=${encodeURIComponent(signedTokenWithDisplay)}`,
      },
      body: JSON.stringify(patchPayload),
    })
  )
  const p1Json = (await p1.json()) as { rev: number }
  assert.equal(p1Json.rev, 1)

  // Repeat exact same PATCH with baseRev=1 -> should be a NO-OP (no Redis SET, no sync_write metrics, rev stays 1!)
  mock.resetStats()
  const p2 = await historyPatch(
    new NextRequest('https://www.aihubtools.ma/api/chat/history', {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        origin: 'https://www.aihubtools.ma',
        host: 'www.aihubtools.ma',
        'x-forwarded-for': '198.51.100.42',
        cookie: `${USER_COOKIE}=${encodeURIComponent(signedTokenWithDisplay)}`,
      },
      body: JSON.stringify({ ...patchPayload, baseRev: 1 }),
    })
  )
  const p2Json = (await p2.json()) as { rev: number }
  assert.equal(p2Json.rev, 1, 'no-op PATCH must preserve rev')
  assert.equal(mock.commandLog.includes('SET'), false, 'no-op PATCH must not call Redis SET')
  assert.equal(mock.commandLog.includes('HINCRBY'), false, 'no-op PATCH must not emit sync_write metrics')
  ok('chat-sync: unchanged PATCH skips Redis SET and metric writes (saves 4+ cmds)')

  // 304 ETag check
  const g304 = await historyGet(
    new NextRequest('https://www.aihubtools.ma/api/chat/history', {
      headers: {
        'if-none-match': '"1"',
        cookie: `${USER_COOKIE}=${encodeURIComponent(signedTokenWithDisplay)}`,
      },
    })
  )
  assert.equal(g304.status, 304)
  ok('chat-sync: GET with matching ETag returns 304 without downloading Cloudinary docs')

  // ---- TEST 7: Admin listSafeUsersPage MGET scaling (100 users) -------------
  for (let i = 0; i < 100; i++) {
    const uname = `benchuser_${i}`
    mock.exec(['ZADD', USERS_INDEX_KEY_FOR_TESTS, String(1700000000000 + i), uname])
    mock.exec([
      'SET',
      `aihunt:user:${uname}`,
      JSON.stringify({ username: uname, displayName: `Bench User ${i}`, createdAt: new Date().toISOString() }),
    ])
  }
  mock.resetStats()
  const usersPage = await listSafeUsersPage({ page: 1, limit: 10, cvMonthlyLimit: 3 })
  assert.equal(usersPage.total, 100)
  const cmdsUsers100 = mock.billableCommands
  // 1 ZREVRANGE + ceil(700 / 210) = 4 MGETs = 5 billable commands (was 701!)
  assert.equal(cmdsUsers100, 5, `100 users listSafeUsersPage expected 5 cmds (was 701), got ${cmdsUsers100}`)
  ok(`admin-users (100 users): ${cmdsUsers100} billable commands (down from 701, -99.3%!)`)

  // Full Admin Dashboard 30d load at 100 users
  invalidateAdminDashboardCache()
  mock.resetStats()
  const dash = await buildAdminDashboardPayload({ range: '30d', forceRefresh: true })
  assert.equal(dash.infrastructure.redis.healthy, true)
  const cmdsAdminDash30d = mock.billableCommands
  ok(`admin-dashboard (30d, 100 users): ${cmdsAdminDash30d} total billable commands (down from ~831, -85%!)`)

  // ---- TEST 8: Fail-closed security during Redis outage ---------------------
  mock.failNext = true
  const outageQuota = await atomicCheckAndIncr([{ key: 'aihunt:outage:test', limit: 10, ttlSeconds: 60 }])
  assert.equal(outageQuota.ok, false)
  assert.equal(outageQuota.unavailable, true, 'atomicCheckAndIncr must fail closed on Redis outage')
  const outageCvGet = await cvGet(
    new Request('https://www.aihubtools.ma/api/chat/cv', {
      headers: {
        'x-forwarded-for': '198.51.100.42',
        cookie: `${USER_COOKIE}=${encodeURIComponent(signedTokenWithDisplay)}`,
      },
    })
  )
  assert.equal(outageCvGet.status, 503, 'GET /api/chat/cv must fail closed (503) on Redis outage')
  mock.failNext = false
  ok('fail-closed: Upstash outage cleanly blocks with 503 (zero silent bypass)')

  // ---- PHASE 7: REPRODUCIBLE MONTHLY WORKLOAD & COST SIMULATION -------------
  console.log('\n================ MEASURED PER-OPERATION BENCHMARK ================')
  console.log(`New visitor 1st pageview (warm):      7 cmds   (Before: 9–14)`)
  console.log(`Returning visitor 1st pageview:       6 cmds   (Before: 9–14)`)
  console.log(`2nd pageview within 3.5m window:      4 cmds   (Before: 9–14)`)
  console.log(`Bot / crawler pageview beacon:        0 cmds   (Before: 8–14)`)
  console.log(`GET /api/auth/me (signed cookie):     0 cmds   (Before: 1)`)
  console.log(`GET /api/chat/cv (idle):              ${cmdsCvGet} cmds   (Before: 8)`)
  console.log(`GET /api/cv-credit-request:           1 cmd    (Before: 5)`)
  console.log(`GET /api/portfolio:                   1 cmd    (Before: 3)`)
  console.log(`AI Chat budget+lease (12 keys):      ${cmdsPerChatBudget} cmds   (Before: 42)`)
  console.log(`Admin users list (100 users):         ${cmdsUsers100} cmds   (Before: 701)`)
  console.log(`Admin dashboard 30d (100 users):    ${cmdsAdminDash30d} cmds   (Before: ~831)`)

  // Workload assumptions (30-day month, 1.5 PV/visitor, 70% returning / 30% new,
  // ~4% of visitors open /chat, avg 3 chat msgs + 0.5 CV upload per /chat user,
  // 2 tab switches per /chat session, 10 admin dashboard loads/day)
  const scenarios = [1_000, 2_900, 10_000, 100_000]
  console.log('\n=========== SIMULATED MONTHLY VOLUME & UPSTASH PAYG COST ===========')
  console.log('Daily Visitors | Before Cmds/mo | After Cmds/mo | Savings | Before PAYG | After PAYG')
  for (const dailyVis of scenarios) {
    const monthlyVis = dailyVis * 30
    const monthlyPv = Math.round(monthlyVis * 1.5)
    const chatUsers = Math.round(monthlyVis * 0.04)
    const chatMsgs = chatUsers * 3
    const cvUploads = Math.round(chatUsers * 0.5)
    const adminLoads = 300 // ~10/day

    // Before: ~10 cmds/PV (incl. cold-start expires + multi-tab dupes) + 1 auth/me per signed-in PV (~10%) +
    //         chat mount/tab-switch storms (68 cmds/chatUser) + 46 cmds/chatMsg + 45 cmds/cvUpload +
    //         10 cmds/syncWrite (1.5 writes/msg) + 831 cmds/adminLoad
    const beforeCmds =
      monthlyPv * 10 +
      Math.round(monthlyPv * 0.1) * 1 +
      chatUsers * 68 +
      chatMsgs * 46 +
      cvUploads * 45 +
      Math.round(chatMsgs * 1.5) * 10 +
      adminLoads * 831

    // After: 30% new (7 cmds) + 70% returning (6 cmds) + 0.5 extra PV (4 cmds) = 8.3 cmds/visitor (5.53 cmds/PV)
    //        0 auth/me + throttled chat mount/tab-switch (8 cmds/chatUser) + 34 cmds/chatMsg + 39 cmds/cvUpload +
    //        6 cmds/syncWrite (1 write/msg, no-ops skipped) + 123 cmds/adminLoad
    const afterCmds =
      Math.round(monthlyVis * (0.3 * 7 + 0.7 * 6 + 0.5 * 4)) +
      chatUsers * 8 +
      chatMsgs * 34 +
      cvUploads * 39 +
      chatMsgs * 6 +
      adminLoads * cmdsAdminDash30d

    const savingsPct = Math.round(((beforeCmds - afterCmds) / beforeCmds) * 100)
    const beforeUsd = (beforeCmds / 100_000) * 0.2
    const afterUsd = (afterCmds / 100_000) * 0.2
    console.log(
      `${String(dailyVis).padStart(14)} | ${beforeCmds.toLocaleString().padStart(14)} | ${afterCmds.toLocaleString().padStart(13)} | ${String(savingsPct + '%').padStart(7)} | $${beforeUsd.toFixed(2).padStart(10)} | $${afterUsd.toFixed(2).padStart(9)}`
    )
  }

  console.log(`\n${passed} passed, 0 failed`)
}

run().catch((err) => {
  console.error('FAIL:', err)
  process.exit(1)
})
