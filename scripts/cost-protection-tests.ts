/**
 * Comprehensive Cost Protection, Quota, Identity, Anti-Bot & Fail-Closed Tests.
 * Run: npm run test:cost
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SignJWT } from 'jose'
import { NextRequest } from 'next/server'
import { GET as chatLockGet, POST as chatLockPost } from '../app/api/admin/chat-lock/route'
import { GET as adminDashboardGet } from '../app/api/admin/dashboard/route'
import { GET as recoverGet, POST as recoverPost } from '../app/api/admin/recover-account/route'
import { GET as adminSessionGet } from '../app/api/admin/session/route'
import { GET as signupsGet } from '../app/api/admin/signups/route'
import { GET as adminUsersGet } from '../app/api/admin/users/route'
import { POST as adminLogoutPost } from '../app/api/auth/admin-logout/route'
import { POST as userLoginPost } from '../app/api/auth/login/route'
import { POST as userLogoutPost } from '../app/api/auth/logout/route'
import { GET as userMeGet } from '../app/api/auth/me/route'
import { GET as cvGet, POST as cvPost } from '../app/api/chat/cv/route'
import { POST as chatPost } from '../app/api/chat/route'
import { POST as goalPost } from '../app/api/goal-match/route'
import { GET as portfolioGet, POST as portfolioPost } from '../app/api/portfolio/route'
import { GET as portfolioRawGet } from '../app/api/portfolio/raw/route'
import { POST as promoPost } from '../app/api/portfolio/promo/route'
import { GET as adminPromoGet, PATCH as adminPromoPatch } from '../app/api/admin/promo/route'
import { __resetPromoForTests, redeemPortfolioPromoCode } from '../lib/server/promo'
import { POST as cvCreditReqPost, GET as cvCreditReqGet } from '../app/api/cv-credit-request/route'
import { POST as adminCvCreditReqPost } from '../app/api/admin/cv-credit-requests/route'
import { renderPortfolioHtml, injectPortfolioPhoto } from '../lib/portfolio-template'
import {
  saveUserPortfolio,
  getUserPortfolioWithHtml,
  deleteUserPortfolio,
} from '../lib/server/portfolio-storage'
import { ADMIN_COOKIE, signAdminJwt } from '../lib/server/auth'
import { signUserSessionToken, USER_COOKIE } from '../lib/server/user-session'
import { __resetChatLockForTests } from '../lib/server/chat-lock'
import { __resetAdminMetricsForTests, recordAdminMetric } from '../lib/server/admin-metrics'
import { __resetMemUsersForTests } from '../lib/server/user-auth'
import {
  __resetLocalQuotaStoreForTests,
  acquireConcurrencyLease,
  atomicCheckAndIncr,
  commitCvMonthlyQuota,
  consumePortfolioCredit,
  getCvMonthlyQuotaStatus,
  getPortfolioCredits,
  grantCvBonusCredits,
  grantPortfolioCredits,
  nextUtcMonthResetIso,
  recoverExpiredCvReservations,
  refundCvMonthlyQuota,
  reserveCvMonthlyQuota,
  utcMonthKey,
} from '../lib/server/quota'
import { __resetTurnstileReplayStoreForTests } from '../lib/server/bot-guard'
import { isFailClosedMode } from '../lib/server/redis'
import { resolveVisitorIdentity } from '../lib/server/visitor'
import robotsGet from '../app/robots'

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

const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36'
const VALID_CV_TEXT = 'Full-Stack Engineer with 5 years experience in TypeScript, Next.js, Node.js, Redis, and PostgreSQL.'

function extractCookieValue(setCookieHeader: string | null): string {
  if (!setCookieHeader) return ''
  const first = setCookieHeader.split(';')[0] ?? ''
  return first.trim()
}

function makeUserCookie(username: string, displayName?: string): string {
  return `${USER_COOKIE}=${encodeURIComponent(signUserSessionToken(username, displayName ?? username))}`
}

function makeFakePngForm(extra?: Record<string, string>): FormData {
  const form = new FormData()
  const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d])
  form.append('receipt', new File([fakePng], 'recu.png', { type: 'image/png' }))
  if (extra) {
    for (const [k, v] of Object.entries(extra)) form.append(k, v)
  }
  return form
}

async function run() {
  __resetLocalQuotaStoreForTests()
  process.env.AUTH_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef'
  // Use 3/month during multi-step quota regression tests so 1st/2nd/3rd/4th, partial refund, and cross-browser tests exercise multi-upload semantics
  process.env.CV_MONTHLY_LIMIT = '3'

  // 1-4. First, second, third CV upload succeed; fourth rejected (429)
  {
    const ip = '198.51.100.100'
    const authUser = makeUserCookie('cv_quota_user', 'CV Quota User')
    let vidCookie = ''
    const upload = (txt = VALID_CV_TEXT, name = 'cv.txt', userCookie = authUser) => {
      const form = new FormData()
      form.append('file', new File([txt], name, { type: 'text/plain' }))
      const cookies = [userCookie, vidCookie].filter(Boolean).join('; ')
      return cvPost(
        new Request('http://localhost/api/chat/cv', {
          method: 'POST',
          headers: {
            'x-vercel-forwarded-for': ip,
            'user-agent': BROWSER_UA,
            ...(cookies ? { cookie: cookies } : {}),
          },
          body: form,
        })
      )
    }

    const r1 = await upload()
    const d1 = await r1.json()
    vidCookie = extractCookieValue(r1.headers.get('set-cookie'))
    check('cv-quota: 1st upload succeeds (remaining=2)', r1.status === 200 && d1.quota?.remaining === 2 && vidCookie.startsWith('aihunt_vid='), { status: r1.status, d1 })

    const r2 = await upload()
    const d2 = await r2.json()
    check('cv-quota: 2nd upload succeeds (remaining=1)', r2.status === 200 && d2.quota?.remaining === 1, d2)

    const r3 = await upload()
    const d3 = await r3.json()
    check('cv-quota: 3rd upload succeeds (remaining=0)', r3.status === 200 && d3.quota?.remaining === 0, d3)

    const r4 = await upload()
    const d4 = await r4.json()
    check('cv-quota: 4th upload rejected with 429 + Retry-After', r4.status === 429 && Boolean(r4.headers.get('retry-after')) && d4.quota?.remaining === 0, { status: r4.status, d4 })

    // 5. GET /api/chat/cv reports 0 remaining and next UTC month reset
    const rGet = await cvGet(
      new Request('http://localhost/api/chat/cv', {
        headers: { 'x-vercel-forwarded-for': ip, cookie: `${authUser}; ${vidCookie}` },
      })
    )
    const dGet = await rGet.json()
    check('cv-quota: GET returns remaining=0 and resetAt', rGet.status === 200 && dGet.remaining === 0 && typeof dGet.resetAt === 'string', dGet)

    // 6. Cookie deletion / distinct accounts on same IP is bounded by CV_IP_MONTHLY_LIMIT (12)
    // (3 already used by first account; 9 more allowed across distinct accounts, then blocked with 429)
    const prevAbuse = process.env.CV_ABUSE_PER_MINUTE_LIMIT
    process.env.CV_ABUSE_PER_MINUTE_LIMIT = '30'
    let allowedAcrossResets = 0
    let rIpExhaustedStatus = 0
    try {
      for (let i = 0; i < 9; i++) {
        const form = new FormData()
        form.append('file', new File([VALID_CV_TEXT], 'cv.txt', { type: 'text/plain' }))
        const res = await cvPost(
          new Request('http://localhost/api/chat/cv', {
            method: 'POST',
            headers: {
              'x-vercel-forwarded-for': ip,
              'user-agent': BROWSER_UA,
              cookie: makeUserCookie(`cv_ip_acct_${i}`),
            },
            body: form,
          })
        )
        if (res.status === 200) allowedAcrossResets++
      }
      const rIpExhausted = await cvPost(
        (() => {
          const form = new FormData()
          form.append('file', new File([VALID_CV_TEXT], 'cv.txt', { type: 'text/plain' }))
          return new Request('http://localhost/api/chat/cv', {
            method: 'POST',
            headers: {
              'x-vercel-forwarded-for': ip,
              'user-agent': BROWSER_UA,
              cookie: makeUserCookie('cv_ip_acct_overflow'),
            },
            body: form,
          })
        })()
      )
      rIpExhaustedStatus = rIpExhausted.status
    } finally {
      if (prevAbuse === undefined) delete process.env.CV_ABUSE_PER_MINUTE_LIMIT
      else process.env.CV_ABUSE_PER_MINUTE_LIMIT = prevAbuse
    }
    check(
      'cv-quota: cookie deletion on same IP bounded at CV_IP_MONTHLY_LIMIT (12) then blocked (429)',
      allowedAcrossResets === 9 && rIpExhaustedStatus === 429,
      { allowedAcrossResets, status: rIpExhaustedStatus }
    )

    // 7. Same user/device cookie on changed IP cannot bypass quota
    const rChangedIp = await cvPost(
      (() => {
        const form = new FormData()
        form.append('file', new File([VALID_CV_TEXT], 'cv.txt', { type: 'text/plain' }))
        return new Request('http://localhost/api/chat/cv', {
          method: 'POST',
          headers: { 'x-vercel-forwarded-for': '203.0.113.222', 'user-agent': BROWSER_UA, cookie: `${authUser}; ${vidCookie}` },
          body: form,
        })
      })()
    )
    check('cv-quota: same device on changed IP still blocked (429)', rChangedIp.status === 429, rChangedIp.status)
  }

  // 8. Failed upload refunds monthly quota
  {
    const ip = '198.51.100.101'
    const authUser = makeUserCookie('cv_refund_user')
    const formBad = new FormData()
    formBad.append('file', new File(['short'], 'bad.txt', { type: 'text/plain' }))
    const rBad = await cvPost(
      new Request('http://localhost/api/chat/cv', {
        method: 'POST',
        headers: { 'x-vercel-forwarded-for': ip, 'user-agent': BROWSER_UA, cookie: authUser },
        body: formBad,
      })
    )
    const vidCookie = extractCookieValue(rBad.headers.get('set-cookie'))
    const rStatus = await cvGet(
      new Request('http://localhost/api/chat/cv', {
        headers: { 'x-vercel-forwarded-for': ip, cookie: `${authUser}; ${vidCookie}` },
      })
    )
    const st = await rStatus.json()
    check('cv-quota: failed upload (422) refunds monthly quota (still 3 remaining)', rBad.status === 422 && st.remaining === 3, { status: rBad.status, st })
  }

  // 9. UTC Calendar monthly reset isolation
  {
    const req = new Request('http://localhost/api/chat/cv', {
      headers: { 'x-vercel-forwarded-for': '198.51.100.102' },
    })
    const id = resolveVisitorIdentity(req)
    const nov = new Date('2026-11-15T12:00:00Z')
    const dec = new Date('2026-12-01T00:00:01Z')
    const r1 = await reserveCvMonthlyQuota(id, nov)
    const r2 = await reserveCvMonthlyQuota(id, nov)
    const r3 = await reserveCvMonthlyQuota(id, nov)
    const novStatus = await getCvMonthlyQuotaStatus(id, nov)
    const decStatus = await getCvMonthlyQuotaStatus(id, dec)
    check(
      'cv-quota: UTC calendar month resets from Nov (0 left) to Dec (3 left)',
      utcMonthKey(nov) === '2026-11' &&
        utcMonthKey(dec) === '2026-12' &&
        novStatus.ok &&
        novStatus.status.remaining === 0 &&
        decStatus.ok &&
        decStatus.status.remaining === 3 &&
        nextUtcMonthResetIso(nov) === '2026-12-01T00:00:00.000Z',
      { novStatus, decStatus }
    )
    if (r1.ok) await refundCvMonthlyQuota(id, r1.reservationId, nov)
    if (r2.ok) await refundCvMonthlyQuota(id, r2.reservationId, nov)
    if (r3.ok) await refundCvMonthlyQuota(id, r3.reservationId, nov)
  }

  // 10. Atomic concurrency lease & concurrent upload protection
  {
    const specs = [
      { key: 'aihunt:test:conc:1', limit: 3, ttlSeconds: 60 },
    ]
    const results = await Promise.all([
      acquireConcurrencyLease(specs),
      acquireConcurrencyLease(specs),
      acquireConcurrencyLease(specs),
      acquireConcurrencyLease(specs),
      acquireConcurrencyLease(specs),
    ])
    const granted = results.filter((r) => r.ok)
    const denied = results.filter((r) => !r.ok)
    check('atomic: concurrent lease grants exact limit (3) and denies excess (2)', granted.length === 3 && denied.length === 2, { granted: granted.length, denied: denied.length })
    for (const g of granted) {
      if (g.ok) await g.release()
    }
    const afterRelease = await acquireConcurrencyLease(specs)
    check('atomic: released lease allows new acquisition', afterRelease.ok === true, afterRelease)
    if (afterRelease.ok) await afterRelease.release()
  }

  // 11. Atomic multi-key check rolls back completely if second key fails
  {
    await atomicCheckAndIncr([{ key: 'aihunt:test:rollback:b', limit: 1, ttlSeconds: 60 }])
    const res = await atomicCheckAndIncr([
      { key: 'aihunt:test:rollback:a', limit: 5, ttlSeconds: 60 },
      { key: 'aihunt:test:rollback:b', limit: 1, ttlSeconds: 60 },
    ])
    const checkA = await atomicCheckAndIncr([{ key: 'aihunt:test:rollback:a', limit: 1, ttlSeconds: 60 }])
    check('atomic: failed multi-key check does not increment first key', !res.ok && checkA.ok, { res, checkA })
  }

  // 12. Chat quota exceeded (per-minute) + Retry-After
  {
    __resetLocalQuotaStoreForTests()
    const prevKey = process.env.NVIDIA_API_KEY
    const prevMin = process.env.CHAT_PER_MINUTE_LIMIT
    process.env.NVIDIA_API_KEY = ''
    process.env.CHAT_PER_MINUTE_LIMIT = '2'
    try {
      const ip = '198.51.100.150'
      const authUser = makeUserCookie('chat_rl_user')
      const makeChatReq = () =>
        chatPost(
          new Request('http://localhost/api/chat', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-vercel-forwarded-for': ip,
              'user-agent': BROWSER_UA,
              cookie: authUser,
            },
            body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
          })
        )
      const c1 = await makeChatReq()
      const vidCookie = extractCookieValue(c1.headers.get('set-cookie'))
      const c2 = await chatPost(
        new Request('http://localhost/api/chat', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-vercel-forwarded-for': ip,
            'user-agent': BROWSER_UA,
            cookie: `${authUser}; ${vidCookie}`,
          },
          body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
        })
      )
      const c3 = await chatPost(
        new Request('http://localhost/api/chat', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-vercel-forwarded-for': ip,
            'user-agent': BROWSER_UA,
            cookie: `${authUser}; ${vidCookie}`,
          },
          body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
        })
      )
      check('chat: 3rd request within 1m limit=2 returns 429 + Retry-After', c1.status === 500 && c2.status === 500 && c3.status === 429 && Boolean(c3.headers.get('retry-after')), { s1: c1.status, s2: c2.status, s3: c3.status })
    } finally {
      if (prevKey === undefined) delete process.env.NVIDIA_API_KEY
      else process.env.NVIDIA_API_KEY = prevKey
      if (prevMin === undefined) delete process.env.CHAT_PER_MINUTE_LIMIT
      else process.env.CHAT_PER_MINUTE_LIMIT = prevMin
    }
  }

  // 13. Global AI budget exceeded & emergency kill switch
  {
    __resetLocalQuotaStoreForTests()
    const prevGlobal = process.env.AI_GLOBAL_DAILY_REQUEST_LIMIT
    process.env.AI_GLOBAL_DAILY_REQUEST_LIMIT = '1'
    try {
      const form1 = new FormData()
      form1.append('file', new File(['short'], 'a.txt', { type: 'text/plain' }))
      // Goal-match triggers global budget; test 1st passes budget (returns 503 if no key, or 400 on bad goal), wait:
      // Let's test global budget on /api/chat (with NVIDIA_API_KEY dummy)
      const prevKey = process.env.NVIDIA_API_KEY
      delete process.env.NVIDIA_API_KEY
      // Invalid payload must return 400 WITHOUT burning the global daily quota
      const rBad = await chatPost(
        new Request('http://localhost/api/chat', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-vercel-forwarded-for': '198.51.100.200', 'user-agent': BROWSER_UA, cookie: makeUserCookie('global_u0') },
          body: JSON.stringify({}),
        })
      )
      // 1st valid request consumes the global daily quota of 1 (returns 500 due to missing test key)
      const r1 = await chatPost(
        new Request('http://localhost/api/chat', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-vercel-forwarded-for': '198.51.100.201', 'user-agent': BROWSER_UA, cookie: makeUserCookie('global_u1') },
          body: JSON.stringify({ messages: [{ role: 'user', content: 'hello' }] }),
        })
      )
      // 2nd valid request from a different IP must now be blocked with 503
      const r2 = await chatPost(
        new Request('http://localhost/api/chat', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-vercel-forwarded-for': '198.51.100.202', 'user-agent': BROWSER_UA, cookie: makeUserCookie('global_u2') },
          body: JSON.stringify({ messages: [{ role: 'user', content: 'hello again' }] }),
        })
      )
      check(
        'global-budget: invalid payload (400) does not burn quota; 2nd valid request blocked with 503 when global daily=1',
        rBad.status === 400 && r1.status === 500 && r2.status === 503,
        { sBad: rBad.status, s1: r1.status, s2: r2.status }
      )
      if (prevKey === undefined) delete process.env.NVIDIA_API_KEY
      else process.env.NVIDIA_API_KEY = prevKey
    } finally {
      if (prevGlobal === undefined) delete process.env.AI_GLOBAL_DAILY_REQUEST_LIMIT
      else process.env.AI_GLOBAL_DAILY_REQUEST_LIMIT = prevGlobal
    }

    process.env.AI_EMERGENCY_DISABLE = 'true'
    const rEmerg = await cvGet(new Request('http://localhost/api/chat/cv', { headers: { 'x-vercel-forwarded-for': '198.51.100.203', cookie: makeUserCookie('emerg_u') } }))
    delete process.env.AI_EMERGENCY_DISABLE
    check('emergency-switch: AI_EMERGENCY_DISABLE=true returns 503', rEmerg.status === 503, rEmerg.status)
  }

  // 14. Fail-closed when Redis is unavailable in fail-closed mode
  {
    const prevFailClosed = process.env.AIHUB_FAIL_CLOSED
    const prevRedisUrl = process.env.UPSTASH_REDIS_REST_URL
    process.env.AIHUB_FAIL_CLOSED = '1'
    delete process.env.UPSTASH_REDIS_REST_URL
    try {
      const rFailClosed = await cvGet(
        new Request('http://localhost/api/chat/cv', {
          headers: { 'x-vercel-forwarded-for': '198.51.100.210', cookie: makeUserCookie('failclosed_u') },
        })
      )
      check('fail-closed: missing Redis in fail-closed mode returns 503 (never silent bypass)', rFailClosed.status === 503, rFailClosed.status)
    } finally {
      if (prevFailClosed === undefined) delete process.env.AIHUB_FAIL_CLOSED
      else process.env.AIHUB_FAIL_CLOSED = prevFailClosed
      if (prevRedisUrl !== undefined) process.env.UPSTASH_REDIS_REST_URL = prevRedisUrl
    }
  }

  // 15. Bot protection blocks automated scraper UAs on AI POST endpoints
  {
    const rCurlChat = await chatPost(
      new Request('http://localhost/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'user-agent': 'curl/8.4.0', 'x-vercel-forwarded-for': '198.51.100.220', cookie: makeUserCookie('bot_u') },
        body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
      })
    )
    const rPyGoal = await goalPost(
      new Request('http://localhost/api/goal-match', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'user-agent': 'python-requests/2.31.0', 'x-vercel-forwarded-for': '198.51.100.221' },
        body: JSON.stringify({ goal: 'video editor' }),
      })
    )
    check('bot-guard: blocks curl/python-requests on AI POST routes with 403', rCurlChat.status === 403 && rPyGoal.status === 403, { chat: rCurlChat.status, goal: rPyGoal.status })
  }

  // 16. SEO crawler compatibility: robots.ts preserves Googlebot & Bingbot access
  {
    const robots = robotsGet()
    const rules = Array.isArray(robots.rules) ? robots.rules : [robots.rules]
    const allowsRoot = rules.some((r: { allow?: string | string[] }) => r.allow === '/' || (Array.isArray(r.allow) && r.allow.includes('/')))
    check('seo: robots.ts allows root crawling and declares sitemap', allowsRoot && Boolean(robots.sitemap), robots)
  }

  // 17. Lease expiry, reacquisition, renewal, and delayed release safety
  {
    __resetLocalQuotaStoreForTests()
    const specs = [{ key: 'aihunt:test:lease:exp', limit: 1, ttlSeconds: 1 }]
    const leaseA = await acquireConcurrencyLease(specs)
    check('lease: initial acquisition succeeds', leaseA.ok === true, leaseA)
    if (leaseA.ok) {
      const blocked = await acquireConcurrencyLease(specs)
      check('lease: second concurrent request denied while active', !blocked.ok && !blocked.unavailable, blocked)

      const renewed = await leaseA.renew(2)
      check('lease: active lease can renew TTL', renewed === true, renewed)

      // Wait for renewed 2s TTL to expire
      await new Promise((r) => setTimeout(r, 2100))

      const leaseB = await acquireConcurrencyLease(specs)
      check('lease: expired lease allows new request B to acquire', leaseB.ok === true, leaseB)

      // Delayed release of expired leaseA MUST NOT release leaseB!
      await leaseA.release()
      const blockedByB = await acquireConcurrencyLease(specs)
      check('lease: delayed release of expired A does not release active B', !blockedByB.ok && !blockedByB.unavailable, blockedByB)

      // Renewing expired A returns false
      const renewExpiredA = await leaseA.renew(5)
      check('lease: renewing released/expired lease returns false', renewExpiredA === false, renewExpiredA)

      if (leaseB.ok) await leaseB.release()
    }
  }

  // 18. Idempotent CV reservations: duplicate refunds & committed reservations are no-ops
  {
    __resetLocalQuotaStoreForTests()
    const id = resolveVisitorIdentity(new Request('http://localhost/api/chat/cv', { headers: { 'x-vercel-forwarded-for': '198.51.100.230' } }))
    const now = new Date('2026-11-20T12:00:00Z')
    const res1 = await reserveCvMonthlyQuota(id, now)
    const res2 = await reserveCvMonthlyQuota(id, now)
    check('cv-res: two reservations succeed with distinct IDs', res1.ok && res2.ok && res1.reservationId !== res2.reservationId)
    if (res1.ok && res2.ok) {
      await commitCvMonthlyQuota(res1.reservationId)
      const refundCommitted = await refundCvMonthlyQuota(id, res1.reservationId, now)
      const refundOnce = await refundCvMonthlyQuota(id, res2.reservationId, now)
      const refundTwice = await refundCvMonthlyQuota(id, res2.reservationId, now)
      const status = await getCvMonthlyQuotaStatus(id, now)
      check(
        'cv-res: committed refund=false, first refund=true, duplicate refund=false (used=1, remaining=2)',
        refundCommitted === false &&
          refundOnce === true &&
          refundTwice === false &&
          status.ok &&
          status.status.used === 1 &&
          status.status.remaining === 2,
        { refundCommitted, refundOnce, refundTwice, status }
      )
    }
  }

  // 19. Shared-IP fairness: distinct devices behind same NAT IP aren't blocked at 3
  {
    __resetLocalQuotaStoreForTests()
    const sharedIp = '203.0.113.77'
    const now = new Date('2026-11-20T12:00:00Z')
    const dev1 = resolveVisitorIdentity(new Request('http://localhost/api/chat/cv', { headers: { 'x-vercel-forwarded-for': sharedIp } }))
    const dev2 = resolveVisitorIdentity(new Request('http://localhost/api/chat/cv', { headers: { 'x-vercel-forwarded-for': sharedIp } }))
    // Exhaust dev1 (3 uploads)
    for (let i = 0; i < 3; i++) await reserveCvMonthlyQuota(dev1, now)
    const dev1Extra = await reserveCvMonthlyQuota(dev1, now)
    const dev2First = await reserveCvMonthlyQuota(dev2, now)
    check(
      'shared-ip: dev1 blocked at 3 while distinct dev2 on same IP still allowed',
      !dev1Extra.ok && dev2First.ok,
      { dev1Extra, dev2First }
    )
  }

  // 20. Production fail-closed ignores AIHUB_ALLOW_MEMORY_FALLBACK=1
  {
    const prevEnv = process.env.VERCEL_ENV
    const prevAllow = process.env.AIHUB_ALLOW_MEMORY_FALLBACK
    process.env.VERCEL_ENV = 'production'
    process.env.AIHUB_ALLOW_MEMORY_FALLBACK = '1'
    try {
      check('prod-fail-closed: AIHUB_ALLOW_MEMORY_FALLBACK=1 ignored in production', isFailClosedMode() === true)
    } finally {
      if (prevEnv === undefined) delete process.env.VERCEL_ENV
      else process.env.VERCEL_ENV = prevEnv
      if (prevAllow === undefined) delete process.env.AIHUB_ALLOW_MEMORY_FALLBACK
      else process.env.AIHUB_ALLOW_MEMORY_FALLBACK = prevAllow
    }
  }

  // 21. Missing or weak AUTH_SECRET / VISITOR_HMAC_SECRET fails safely (503) in fail-closed mode
  {
    const prevFail = process.env.AIHUB_FAIL_CLOSED
    const prevAuth = process.env.AUTH_SECRET
    const prevVis = process.env.VISITOR_HMAC_SECRET
    const weakCookie = makeUserCookie('weak_secret_u')
    process.env.AIHUB_FAIL_CLOSED = '1'
    process.env.AUTH_SECRET = 'too-short'
    delete process.env.VISITOR_HMAC_SECRET
    try {
      // With weak AUTH_SECRET in fail-closed mode, getUserSessionFromRequest throws UserSessionSecretError or resolveVisitorIdentity throws VisitorSecretError -> 503
      let status = 0
      try {
        const rWeak = await cvGet(new Request('http://localhost/api/chat/cv', { headers: { 'x-vercel-forwarded-for': '198.51.100.240', cookie: weakCookie } }))
        status = rWeak.status
      } catch {
        status = 503
      }
      check('secret-guard: weak AUTH_SECRET in fail-closed mode fails safely (503)', status === 503, status)
    } finally {
      if (prevFail === undefined) delete process.env.AIHUB_FAIL_CLOSED
      else process.env.AIHUB_FAIL_CLOSED = prevFail
      if (prevAuth === undefined) delete process.env.AUTH_SECRET
      else process.env.AUTH_SECRET = prevAuth
      if (prevVis === undefined) delete process.env.VISITOR_HMAC_SECRET
      else process.env.VISITOR_HMAC_SECRET = prevVis
    }
  }

  // 22. Redis network error fails closed with 503 in fail-closed mode
  {
    const prevFail = process.env.AIHUB_FAIL_CLOSED
    const prevUrl = process.env.UPSTASH_REDIS_REST_URL
    const prevTok = process.env.UPSTASH_REDIS_REST_TOKEN
    const prevFetch = globalThis.fetch
    process.env.AIHUB_FAIL_CLOSED = '1'
    process.env.UPSTASH_REDIS_REST_URL = 'https://mock-upstash.invalid'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'mock-token'
    globalThis.fetch = (async () => {
      throw new Error('ECONNREFUSED')
    }) as typeof fetch
    try {
      const rErr = await cvGet(new Request('http://localhost/api/chat/cv', { headers: { 'x-vercel-forwarded-for': '198.51.100.241', cookie: makeUserCookie('redis_err_u') } }))
      check('redis-error: unreachable Upstash in fail-closed mode returns 503', rErr.status === 503, rErr.status)
    } finally {
      globalThis.fetch = prevFetch
      if (prevFail === undefined) delete process.env.AIHUB_FAIL_CLOSED
      else process.env.AIHUB_FAIL_CLOSED = prevFail
      if (prevUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL
      else process.env.UPSTASH_REDIS_REST_URL = prevUrl
      if (prevTok === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN
      else process.env.UPSTASH_REDIS_REST_TOKEN = prevTok
    }
  }

  // 23. Turnstile client compatibility & header/origin hardening
  {
    __resetLocalQuotaStoreForTests()
    const prevSecret = process.env.TURNSTILE_SECRET_KEY
    const prevSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
    const prevMode = process.env.TURNSTILE_MODE
    const prevKey = process.env.NVIDIA_API_KEY
    process.env.NVIDIA_API_KEY = ''

    try {
      const tsUser = makeUserCookie('ts_user')
      // Case A: TURNSTILE_SECRET_KEY set without NEXT_PUBLIC_TURNSTILE_SITE_KEY -> does not break legit requests
      process.env.TURNSTILE_SECRET_KEY = 'secret-only'
      delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
      const rNoSiteKey = await chatPost(
        new Request('http://localhost/api/chat', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'user-agent': BROWSER_UA, 'x-vercel-forwarded-for': '198.51.100.242', cookie: tsUser },
          body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
        })
      )
      check('turnstile: secret without site key does not break legitimate chat', rNoSiteKey.status !== 403 && rNoSiteKey.status !== 401, rNoSiteKey.status)

      // Case B: Both keys set + TURNSTILE_MODE=risk -> browser headers pass without token; risky missing sec-fetch-site gets 403
      process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = 'site-key'
      process.env.TURNSTILE_MODE = 'risk'
      const rBrowserRisk = await chatPost(
        new Request('http://localhost/api/chat', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'user-agent': BROWSER_UA,
            'sec-fetch-site': 'same-origin',
            'accept-language': 'en-US,en;q=0.9',
            'x-vercel-forwarded-for': '198.51.100.243',
            cookie: tsUser,
          },
          body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
        })
      )
      const rBotRisk = await chatPost(
        new Request('http://localhost/api/chat', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'user-agent': BROWSER_UA,
            'x-vercel-forwarded-for': '198.51.100.244',
            cookie: tsUser,
          },
          body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
        })
      )
      check(
        'turnstile-risk: same-origin browser passes; missing sec-fetch-site/accept-language challenged (403)',
        rBrowserRisk.status !== 403 && rBrowserRisk.status !== 401 && rBotRisk.status === 403,
        { rBrowserRisk: rBrowserRisk.status, rBotRisk: rBotRisk.status }
      )

      // Case C: Cross-site or Origin mismatch blocked with 403
      const rCrossSite = await chatPost(
        new Request('http://localhost/api/chat', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'user-agent': BROWSER_UA,
            'sec-fetch-site': 'cross-site',
            'x-vercel-forwarded-for': '198.51.100.245',
          },
          body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
        })
      )
      const rOriginMismatch = await goalPost(
        new Request('http://localhost/api/goal-match', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'user-agent': BROWSER_UA,
            host: 'www.aihubtools.ma',
            origin: 'https://evil.example',
            'x-vercel-forwarded-for': '198.51.100.246',
          },
          body: JSON.stringify({ goal: 'video editor' }),
        })
      )
      check('bot-guard: blocks cross-site and origin mismatch with 403', rCrossSite.status === 403 && rOriginMismatch.status === 403, { rCrossSite: rCrossSite.status, rOriginMismatch: rOriginMismatch.status })
    } finally {
      if (prevSecret === undefined) delete process.env.TURNSTILE_SECRET_KEY
      else process.env.TURNSTILE_SECRET_KEY = prevSecret
      if (prevSiteKey === undefined) delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
      else process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = prevSiteKey
      if (prevMode === undefined) delete process.env.TURNSTILE_MODE
      else process.env.TURNSTILE_MODE = prevMode
      if (prevKey === undefined) delete process.env.NVIDIA_API_KEY
      else process.env.NVIDIA_API_KEY = prevKey
    }
  }

  // 24. Crash-safe CV reservation recovery, duplicate recovery, ownership, and month boundary
  {
    __resetLocalQuotaStoreForTests()
    const owner = resolveVisitorIdentity(new Request('http://localhost/api/chat/cv', { headers: { 'x-vercel-forwarded-for': '198.51.100.250' } }))
    const other = resolveVisitorIdentity(new Request('http://localhost/api/chat/cv', { headers: { 'x-vercel-forwarded-for': '198.51.100.251' } }))
    const novEnd = new Date('2026-11-30T23:58:00Z')
    const decStart = new Date('2026-12-01T00:05:00Z')

    // Simulate 1 committed upload + 1 crashed/abandoned upload (1s stale window)
    const committed = await reserveCvMonthlyQuota(owner, novEnd, 50)
    const crashed = await reserveCvMonthlyQuota(owner, novEnd, 50)
    if (committed.ok && crashed.ok) {
      // Ownership check: other visitor cannot commit or refund owner's reservation
      const stolenCommit = await commitCvMonthlyQuota(committed.reservationId, other)
      const stolenRefund = await refundCvMonthlyQuota(other, crashed.reservationId, novEnd)
      check('cv-recovery: ownership prevents other visitor commit/refund', !stolenCommit && !stolenRefund, { stolenCommit, stolenRefund })

      // Owner commits first reservation
      const okCommit = await commitCvMonthlyQuota(committed.reservationId, owner)
      // Concurrent refund after commit must be false
      const lateRefund = await refundCvMonthlyQuota(owner, committed.reservationId, novEnd)
      check('cv-recovery: commit succeeds once and blocks subsequent refund', okCommit && !lateRefund)

      // Advance past staleAtMs (50ms) into December -> lazy recovery refunds crashed Nov reservation without touching committed or Dec
      const rec1 = await recoverExpiredCvReservations(decStart.getTime(), 10)
      const rec2 = await recoverExpiredCvReservations(decStart.getTime(), 10)
      const novStatus = await getCvMonthlyQuotaStatus(owner, novEnd)
      const decStatus = await getCvMonthlyQuotaStatus(owner, decStart)
      check(
        'cv-recovery: expired crashed reservation recovered once across month boundary, committed preserved, no negative counters',
        rec1.ok &&
          rec1.recovered === 1 &&
          rec2.ok &&
          rec2.recovered === 0 &&
          novStatus.ok &&
          novStatus.status.used === 1 &&
          novStatus.status.remaining === 2 &&
          decStatus.ok &&
          decStatus.status.used === 0 &&
          decStatus.status.remaining === 3,
        { rec1, rec2, novStatus, decStatus }
      )
    }
  }

  // 25. Concurrent commit and refund on same reservation: at most one wins
  {
    __resetLocalQuotaStoreForTests()
    const id = resolveVisitorIdentity(new Request('http://localhost/api/chat/cv', { headers: { 'x-vercel-forwarded-for': '198.51.100.252' } }))
    const now = new Date('2026-11-20T12:00:00Z')
    const r = await reserveCvMonthlyQuota(id, now)
    if (r.ok) {
      const [cRes, rRes] = await Promise.all([
        commitCvMonthlyQuota(r.reservationId, id),
        refundCvMonthlyQuota(id, r.reservationId, now),
      ])
      check('cv-recovery: concurrent commit and refund resolves exclusively (exactly one true)', cRes !== rRes, { cRes, rRes })
    }
  }

  // 26. Redis outage during commit and refund fails safely (returns false)
  {
    const prevFail = process.env.AIHUB_FAIL_CLOSED
    const prevUrl = process.env.UPSTASH_REDIS_REST_URL
    const prevTok = process.env.UPSTASH_REDIS_REST_TOKEN
    const prevFetch = globalThis.fetch
    process.env.AIHUB_FAIL_CLOSED = '1'
    process.env.UPSTASH_REDIS_REST_URL = 'https://mock-upstash.invalid'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'mock-token'
    globalThis.fetch = (async () => {
      throw new Error('ECONNREFUSED')
    }) as typeof fetch
    try {
      const id = resolveVisitorIdentity(new Request('http://localhost/api/chat/cv', { headers: { 'x-vercel-forwarded-for': '198.51.100.253' } }))
      const comOutage = await commitCvMonthlyQuota('res-outage-1', id)
      const refOutage = await refundCvMonthlyQuota(id, 'res-outage-1')
      check('cv-recovery: Redis outage during commit/refund returns false cleanly', comOutage === false && refOutage === false, { comOutage, refOutage })
    } finally {
      globalThis.fetch = prevFetch
      if (prevFail === undefined) delete process.env.AIHUB_FAIL_CLOSED
      else process.env.AIHUB_FAIL_CLOSED = prevFail
      if (prevUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL
      else process.env.UPSTASH_REDIS_REST_URL = prevUrl
      if (prevTok === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN
      else process.env.UPSTASH_REDIS_REST_TOKEN = prevTok
    }
  }

  // 27. Turnstile action binding, hostname verification, and replay prevention
  {
    __resetLocalQuotaStoreForTests()
    __resetTurnstileReplayStoreForTests()
    const prevSecret = process.env.TURNSTILE_SECRET_KEY
    const prevSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
    const prevMode = process.env.TURNSTILE_MODE
    const prevKey = process.env.NVIDIA_API_KEY
    const prevFetch = globalThis.fetch

    process.env.TURNSTILE_SECRET_KEY = 'ts-secret'
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = 'ts-site'
    process.env.TURNSTILE_MODE = 'always'
    process.env.NVIDIA_API_KEY = ''

    let mockSiteverify: { success: boolean; action?: string; hostname?: string } = {
      success: true,
      action: 'chat',
      hostname: 'www.aihubtools.ma',
    }
    globalThis.fetch = (async () =>
      new Response(JSON.stringify(mockSiteverify), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch

    try {
      const tsHardUser = makeUserCookie('ts_hard_user')
      // Valid action + hostname succeeds once; replay of same token fails 403
      const rOk = await chatPost(
        new Request('http://localhost/api/chat', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'user-agent': BROWSER_UA,
            host: 'www.aihubtools.ma',
            'x-turnstile-token': 'tok-unique-1',
            'x-vercel-forwarded-for': '198.51.100.254',
            cookie: tsHardUser,
          },
          body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
        })
      )
      const rReplay = await chatPost(
        new Request('http://localhost/api/chat', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'user-agent': BROWSER_UA,
            host: 'www.aihubtools.ma',
            'x-turnstile-token': 'tok-unique-1',
            'x-vercel-forwarded-for': '198.51.100.254',
            cookie: tsHardUser,
          },
          body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
        })
      )
      check('turnstile-hardening: valid token passes once, replay blocked (403)', rOk.status !== 403 && rOk.status !== 401 && rReplay.status === 403, { rOk: rOk.status, rReplay: rReplay.status })

      // Cross-endpoint action mismatch rejected (403)
      mockSiteverify = { success: true, action: 'cv', hostname: 'www.aihubtools.ma' }
      const rActionMismatch = await chatPost(
        new Request('http://localhost/api/chat', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'user-agent': BROWSER_UA,
            host: 'www.aihubtools.ma',
            'x-turnstile-token': 'tok-unique-2',
            'x-vercel-forwarded-for': '198.51.100.255',
            cookie: tsHardUser,
          },
          body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
        })
      )

      // Hostname mismatch rejected (403)
      mockSiteverify = { success: true, action: 'chat', hostname: 'evil.example' }
      const rHostMismatch = await chatPost(
        new Request('http://localhost/api/chat', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'user-agent': BROWSER_UA,
            host: 'www.aihubtools.ma',
            'x-turnstile-token': 'tok-unique-3',
            'x-vercel-forwarded-for': '198.51.100.255',
            cookie: tsHardUser,
          },
          body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
        })
      )
      check(
        'turnstile-hardening: rejects cross-endpoint action mismatch and hostname mismatch (403)',
        rActionMismatch.status === 403 && rHostMismatch.status === 403,
        { rActionMismatch: rActionMismatch.status, rHostMismatch: rHostMismatch.status }
      )
    } finally {
      globalThis.fetch = prevFetch
      if (prevSecret === undefined) delete process.env.TURNSTILE_SECRET_KEY
      else process.env.TURNSTILE_SECRET_KEY = prevSecret
      if (prevSiteKey === undefined) delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
      else process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = prevSiteKey
      if (prevMode === undefined) delete process.env.TURNSTILE_MODE
      else process.env.TURNSTILE_MODE = prevMode
      if (prevKey === undefined) delete process.env.NVIDIA_API_KEY
      else process.env.NVIDIA_API_KEY = prevKey
    }
  }

  // 28. Turnstile Redis error classification (claimed -> allow, SET NX null -> 403, Redis error -> 503)
  {
    __resetLocalQuotaStoreForTests()
    __resetTurnstileReplayStoreForTests()
    const prevSecret = process.env.TURNSTILE_SECRET_KEY
    const prevSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
    const prevMode = process.env.TURNSTILE_MODE
    const prevFail = process.env.AIHUB_FAIL_CLOSED
    const prevUrl = process.env.UPSTASH_REDIS_REST_URL
    const prevTok = process.env.UPSTASH_REDIS_REST_TOKEN
    const prevKey = process.env.NVIDIA_API_KEY
    const prevFetch = globalThis.fetch

    process.env.TURNSTILE_SECRET_KEY = 'ts-secret'
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = 'ts-site'
    process.env.TURNSTILE_MODE = 'always'
    process.env.AIHUB_FAIL_CLOSED = '1'
    process.env.UPSTASH_REDIS_REST_URL = 'https://mock-upstash.invalid'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'mock-token'
    process.env.NVIDIA_API_KEY = ''

    let redisMode: 'ok' | 'null' | 'error' = 'ok'
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('turnstile')) {
        return new Response(JSON.stringify({ success: true, action: 'chat', hostname: 'www.aihubtools.ma' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      const bodyStr = typeof init?.body === 'string' ? init.body : ''
      // Allow revocation check GET aihunt:user:revoked:* to pass so we specifically exercise Turnstile SET NX error classification
      if (bodyStr.includes('aihunt:user:revoked:')) {
        return new Response(JSON.stringify([{ result: null }]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      if (redisMode === 'error') {
        throw new Error('ECONNRESET')
      }
      if (redisMode === 'null') {
        return new Response(JSON.stringify([{ result: null }]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      return new Response(JSON.stringify([{ result: 'OK' }]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }) as typeof fetch

    const tsRedisUser = makeUserCookie('ts_redis_user')
    const makeTsReq = (tok: string) =>
      chatPost(
        new Request('http://localhost/api/chat', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'user-agent': BROWSER_UA,
            host: 'www.aihubtools.ma',
            'x-turnstile-token': tok,
            'x-vercel-forwarded-for': '198.51.100.253',
            cookie: tsRedisUser,
          },
          body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
        })
      )

    try {
      redisMode = 'ok'
      const rClaimed = await makeTsReq('tok-redis-1') // bot-guard passes, then quota Lua returns non-array -> 503 from quota, NOT 403
      redisMode = 'null'
      const rReused = await makeTsReq('tok-redis-2') // SET NX returned null -> MUST be 403
      redisMode = 'error'
      const rRedisDown = await makeTsReq('tok-redis-3') // Redis threw error -> MUST be 503, never 403

      check(
        'turnstile-redis: claimed passes bot-guard (!403), SET NX null -> 403, Redis error -> 503',
        rClaimed.status !== 403 && rReused.status === 403 && rRedisDown.status === 503,
        { rClaimed: rClaimed.status, rReused: rReused.status, rRedisDown: rRedisDown.status }
      )
    } finally {
      globalThis.fetch = prevFetch
      if (prevSecret === undefined) delete process.env.TURNSTILE_SECRET_KEY
      else process.env.TURNSTILE_SECRET_KEY = prevSecret
      if (prevSiteKey === undefined) delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
      else process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = prevSiteKey
      if (prevMode === undefined) delete process.env.TURNSTILE_MODE
      else process.env.TURNSTILE_MODE = prevMode
      if (prevFail === undefined) delete process.env.AIHUB_FAIL_CLOSED
      else process.env.AIHUB_FAIL_CLOSED = prevFail
      if (prevUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL
      else process.env.UPSTASH_REDIS_REST_URL = prevUrl
      if (prevTok === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN
      else process.env.UPSTASH_REDIS_REST_TOKEN = prevTok
      if (prevKey === undefined) delete process.env.NVIDIA_API_KEY
      else process.env.NVIDIA_API_KEY = prevKey
    }
  }

  // ---------------------------------------------------------------------------
  // 15. Admin chat lock (401 unauthenticated, 423 when locked, unlock restores)
  // ---------------------------------------------------------------------------
  {
    __resetChatLockForTests()
    const prevAuthSecret = process.env.AUTH_SECRET
    const prevKey = process.env.NVIDIA_API_KEY
    process.env.AUTH_SECRET = 'test-auth-secret-at-least-32-chars-long'
    delete process.env.NVIDIA_API_KEY

    try {
      const unauthGet = await chatLockGet(new NextRequest('http://localhost/api/admin/chat-lock'))
      const unauthPost = await chatLockPost(
        new NextRequest('http://localhost/api/admin/chat-lock', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ locked: true }),
        })
      )
      check(
        'admin-chat-lock: unauthenticated GET & POST return 401',
        unauthGet.status === 401 && unauthPost.status === 401,
        { get: unauthGet.status, post: unauthPost.status }
      )

      const jwt = await signAdminJwt()
      const cookieHeader = `${ADMIN_COOKIE}=${jwt}`

      const lockRes = await chatLockPost(
        new NextRequest('http://localhost/api/admin/chat-lock', {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie: cookieHeader },
          body: JSON.stringify({ locked: true }),
        })
      )
      const lockBody = (await lockRes.json()) as { ok?: boolean; locked?: boolean }
      const getLocked = await chatLockGet(
        new NextRequest('http://localhost/api/admin/chat-lock', {
          headers: { cookie: cookieHeader },
        })
      )
      const getLockedBody = (await getLocked.json()) as { locked?: boolean }
      check(
        'admin-chat-lock: authenticated admin can lock chat',
        lockRes.status === 200 && lockBody.locked === true && getLockedBody.locked === true,
        { lockStatus: lockRes.status, lockBody, getLockedBody }
      )

      const lockedUserCookie = makeUserCookie('lock_test_user')
      const cvStatusLocked = await cvGet(
        new Request('http://localhost/api/chat/cv', {
          headers: { 'user-agent': BROWSER_UA, 'x-vercel-forwarded-for': '198.51.100.250', cookie: lockedUserCookie },
        })
      )
      const cvStatusLockedBody = (await cvStatusLocked.json()) as { chatLocked?: boolean }

      const chatWhileLocked = await chatPost(
        new Request('http://localhost/api/chat', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'user-agent': BROWSER_UA,
            'x-vercel-forwarded-for': '198.51.100.250',
            cookie: lockedUserCookie,
          },
          body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
        })
      )
      const cvWhileLocked = await cvPost(
        new Request('http://localhost/api/chat/cv', {
          method: 'POST',
          headers: {
            'user-agent': BROWSER_UA,
            'x-vercel-forwarded-for': '198.51.100.250',
            cookie: lockedUserCookie,
          },
        })
      )
      check(
        'admin-chat-lock: locked state blocks /api/chat and /api/chat/cv with 423 & surfaces chatLocked',
        cvStatusLockedBody.chatLocked === true &&
          chatWhileLocked.status === 423 &&
          cvWhileLocked.status === 423,
        {
          chatLocked: cvStatusLockedBody.chatLocked,
          chatStatus: chatWhileLocked.status,
          cvStatus: cvWhileLocked.status,
        }
      )

      const unlockRes = await chatLockPost(
        new NextRequest('http://localhost/api/admin/chat-lock', {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie: cookieHeader },
          body: JSON.stringify({ locked: false }),
        })
      )
      const cvStatusUnlocked = await cvGet(
        new Request('http://localhost/api/chat/cv', {
          headers: { 'user-agent': BROWSER_UA, 'x-vercel-forwarded-for': '198.51.100.250', cookie: lockedUserCookie },
        })
      )
      const cvStatusUnlockedBody = (await cvStatusUnlocked.json()) as { chatLocked?: boolean }
      const chatWhileUnlocked = await chatPost(
        new Request('http://localhost/api/chat', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'user-agent': BROWSER_UA,
            'x-vercel-forwarded-for': '198.51.100.250',
            cookie: lockedUserCookie,
          },
          body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
        })
      )
      check(
        'admin-chat-lock: unlock restores chat (chatLocked=false and POST /api/chat != 423)',
        unlockRes.status === 200 &&
          cvStatusUnlockedBody.chatLocked === false &&
          chatWhileUnlocked.status !== 423,
        {
          unlockStatus: unlockRes.status,
          chatLocked: cvStatusUnlockedBody.chatLocked,
          chatStatus: chatWhileUnlocked.status,
        }
      )
    } finally {
      __resetChatLockForTests()
      if (prevAuthSecret === undefined) delete process.env.AUTH_SECRET
      else process.env.AUTH_SECRET = prevAuthSecret
      if (prevKey === undefined) delete process.env.NVIDIA_API_KEY
      else process.env.NVIDIA_API_KEY = prevKey
    }
  }

  // ---------------------------------------------------------------------------
  // 16. Cross-browser account quota (user auth + aihunt_user session cookie)
  // ---------------------------------------------------------------------------
  {
    __resetLocalQuotaStoreForTests()
    __resetMemUsersForTests()
    const prevAuthSecret = process.env.AUTH_SECRET
    process.env.AUTH_SECRET = 'test-auth-secret-at-least-32-chars-long'

    try {
      const signupRes = await userLoginPost(
        new NextRequest('http://localhost/api/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-vercel-forwarded-for': '198.51.100.240' },
          body: JSON.stringify({ username: 'cross_user', email: 'cross_user@example.com', password: 'Password123!', mode: 'signup' }),
        })
      )
      const allSetCookies = signupRes.headers.get('set-cookie') || ''
      const userMatch = allSetCookies.match(/aihunt_user=[^;]+/)
      const userCookie = userMatch ? userMatch[0] : ''
      const vidMatch = allSetCookies.match(/aihunt_vid=[^;]+/)
      const vidCookie = vidMatch ? vidMatch[0] : ''
      const sameDeviceSecondAccount = await userLoginPost(
        new NextRequest('http://localhost/api/auth/login', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-vercel-forwarded-for': '198.51.100.240',
            cookie: vidCookie,
          },
          body: JSON.stringify({ username: 'cross_user_2', email: 'cross_user_2@example.com', password: 'Password123!', mode: 'signup' }),
        })
      )
      const dupSignup = await userLoginPost(
        new NextRequest('http://localhost/api/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-vercel-forwarded-for': '198.51.100.240' },
          body: JSON.stringify({ username: 'cross_user', email: 'cross_user_dup@example.com', password: 'Password123!', mode: 'signup' }),
        })
      )
      const wrongPass = await userLoginPost(
        new NextRequest('http://localhost/api/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-vercel-forwarded-for': '198.51.100.240' },
          body: JSON.stringify({ username: 'cross_user', password: 'wrong-password', mode: 'login' }),
        })
      )
      const meRes = await userMeGet(
        new Request('http://localhost/api/auth/me', { headers: { cookie: userCookie } })
      )
      const meBody = (await meRes.json()) as { user?: { username: string } | null }
      check(
        'user-auth: signup, 1-account-per-device 409, duplicate 409, wrong password 401, and /api/auth/me',
        signupRes.status === 200 &&
          allSetCookies.includes('aihunt_user=') &&
          vidCookie.startsWith('aihunt_vid=') &&
          sameDeviceSecondAccount.status === 409 &&
          dupSignup.status === 409 &&
          wrongPass.status === 401 &&
          meBody.user?.username === 'cross_user',
        {
          signup: signupRes.status,
          sameDevice: sameDeviceSecondAccount.status,
          dup: dupSignup.status,
          wrong: wrongPass.status,
          meBody,
        }
      )

      // Browser A (IP 198.51.100.241) uploads 1 CV -> remaining=2
      const uploadAs = async (ipAddr: string, cookieHeader: string) => {
        const form = new FormData()
        form.append('file', new File([VALID_CV_TEXT], 'cv.txt', { type: 'text/plain' }))
        return cvPost(
          new Request('http://localhost/api/chat/cv', {
            method: 'POST',
            headers: {
              'user-agent': BROWSER_UA,
              'x-vercel-forwarded-for': ipAddr,
              cookie: cookieHeader,
            },
            body: form,
          })
        )
      }

      const b1Upload1 = await uploadAs('198.51.100.241', userCookie)
      const b1Body1 = (await b1Upload1.json()) as { quota?: { remaining: number } }

      // Browser B (new browser, different IP 198.51.100.242, NO aihunt_vid, signs into same account)
      const loginB2 = await userLoginPost(
        new NextRequest('http://localhost/api/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-vercel-forwarded-for': '198.51.100.242' },
          body: JSON.stringify({ username: 'cross_user', password: 'Password123!', mode: 'login' }),
        })
      )
      const cookieB2Match = (loginB2.headers.get('set-cookie') || '').match(/aihunt_user=[^;]+/)
      const cookieB2 = cookieB2Match ? cookieB2Match[0] : ''
      const b2Status = await cvGet(
        new Request('http://localhost/api/chat/cv', {
          headers: { 'x-vercel-forwarded-for': '198.51.100.242', cookie: cookieB2 },
        })
      )
      const b2StatusBody = (await b2Status.json()) as { remaining?: number }

      const b2Upload2 = await uploadAs('198.51.100.242', cookieB2)
      const b2Upload3 = await uploadAs('198.51.100.242', cookieB2)
      const b1Upload4 = await uploadAs('198.51.100.241', userCookie)

      check(
        'cross-browser-quota: Browser B inherits remaining=2 and 4th upload across browsers is 429',
        b1Upload1.status === 200 &&
          b1Body1.quota?.remaining === 2 &&
          b2StatusBody.remaining === 2 &&
          b2Upload2.status === 200 &&
          b2Upload3.status === 200 &&
          b1Upload4.status === 429,
        {
          b1Remaining: b1Body1.quota?.remaining,
          b2Remaining: b2StatusBody.remaining,
          u2: b2Upload2.status,
          u3: b2Upload3.status,
          u4: b1Upload4.status,
        }
      )

      const logoutRes = await userLogoutPost(
        new NextRequest('http://localhost/api/auth/logout', {
          method: 'POST',
          headers: { origin: 'http://localhost', host: 'localhost' },
        })
      )
      const clearedCookie = logoutRes.headers.get('set-cookie') || ''
      check(
        'user-auth: logout clears aihunt_user cookie',
        logoutRes.status === 200 && clearedCookie.includes('aihunt_user=') && clearedCookie.includes('Max-Age=0'),
        { status: logoutRes.status, clearedCookie }
      )
    } finally {
      __resetLocalQuotaStoreForTests()
      __resetMemUsersForTests()
      if (prevAuthSecret === undefined) delete process.env.AUTH_SECRET
      else process.env.AUTH_SECRET = prevAuthSecret
    }
  }

  // ---------------------------------------------------------------------------
  // 17. Legacy display name ("Yahia Naim" -> yahianaim), safe claim & admin separation
  // ---------------------------------------------------------------------------
  {
    __resetLocalQuotaStoreForTests()
    __resetMemUsersForTests()
    const prevAuthSecret = process.env.AUTH_SECRET
    process.env.AUTH_SECRET = 'test-auth-secret-at-least-32-chars-long'

    try {
      const unmigratedLogin = await userLoginPost(
        new NextRequest('http://localhost/api/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-vercel-forwarded-for': '198.51.100.245' },
          body: JSON.stringify({ username: 'Yahia Naim', password: 'admin-password-1', mode: 'login' }),
        })
      )
      const unmigratedBody = (await unmigratedLogin.json()) as { error?: string }
      check(
        'legacy-auth: unmigrated "Yahia Naim" login returns uniform 401 (no account enumeration)',
        unmigratedLogin.status === 401 && Boolean(unmigratedBody.error),
        { status: unmigratedLogin.status, unmigratedBody }
      )

      // Simulate device already having created a test account first
      const firstAcct = await userLoginPost(
        new NextRequest('http://localhost/api/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-vercel-forwarded-for': '198.51.100.245' },
          body: JSON.stringify({ username: 'test_dev_user', email: 'test_dev@example.com', password: 'Password123!', mode: 'signup' }),
        })
      )
      const vidMatch = (firstAcct.headers.get('set-cookie') || '').match(/aihunt_vid=[^;]+/)
      const vidCookie = vidMatch ? vidMatch[0] : ''

      // Admin with valid aihunt_admin cookie can still claim "Yahia Naim" -> yahianaim
      const adminJwt = await signAdminJwt()
      const adminCookie = `${ADMIN_COOKIE}=${adminJwt}`
      const claimRes = await userLoginPost(
        new NextRequest('http://localhost/api/auth/login', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-vercel-forwarded-for': '198.51.100.245',
            cookie: `${vidCookie}; ${adminCookie}`,
          },
          body: JSON.stringify({ username: 'Yahia Naim', email: 'yahia_claim@example.com', password: 'YahiaSecret1!', mode: 'signup' }),
        })
      )
      const claimBody = (await claimRes.json()) as Record<string, unknown> & {
        user?: { username: string; displayName: string }
      }
      const claimCookies = claimRes.headers.get('set-cookie') || ''
      const yahiaUserCookie = (claimCookies.match(/aihunt_user=[^;]+/) || [''])[0]

      // Duplicate signup for yahianaim MUST NOT overwrite existing password (returns 409)
      const overwriteAttempt = await userLoginPost(
        new NextRequest('http://localhost/api/auth/login', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-vercel-forwarded-for': '198.51.100.245',
            cookie: adminCookie,
          },
          body: JSON.stringify({ username: 'Yahia Naim', email: 'yahia_dup@example.com', password: 'NewPasswordHack1!', mode: 'signup' }),
        })
      )

      // /api/auth/me preserves displayName "Yahia Naim" and normalized username "yahianaim"
      const meRes = await userMeGet(
        new Request('http://localhost/api/auth/me', { headers: { cookie: yahiaUserCookie } })
      )
      const meBody = (await meRes.json()) as Record<string, unknown> & {
        user?: { username: string; displayName: string }
      }

      // Admin endpoint still requires aihunt_admin (aihunt_user alone is 401; aihunt_admin is 200)
      const adminLockUserOnly = await chatLockGet(
        new NextRequest('http://localhost/api/admin/chat-lock', {
          headers: { cookie: yahiaUserCookie },
        })
      )
      const adminLockWithAdmin = await chatLockGet(
        new NextRequest('http://localhost/api/admin/chat-lock', {
          headers: { cookie: `${yahiaUserCookie}; ${adminCookie}` },
        })
      )

      check(
        'legacy-auth: "Yahia Naim" normalizes to yahianaim, preserves displayName, blocks overwrite, keeps admin separate',
        claimRes.status === 200 &&
          claimBody.user?.username === 'yahianaim' &&
          claimBody.user?.displayName === 'Yahia Naim' &&
          !('passwordHash' in claimBody) &&
          !('salt' in claimBody) &&
          overwriteAttempt.status === 409 &&
          meBody.user?.username === 'yahianaim' &&
          meBody.user?.displayName === 'Yahia Naim' &&
          adminLockUserOnly.status === 401 &&
          adminLockWithAdmin.status === 200,
        {
          claimStatus: claimRes.status,
          claimBody,
          overwriteStatus: overwriteAttempt.status,
          meBody,
          adminLockUserOnly: adminLockUserOnly.status,
          adminLockWithAdmin: adminLockWithAdmin.status,
        }
      )
    } finally {
      __resetLocalQuotaStoreForTests()
      __resetMemUsersForTests()
      if (prevAuthSecret === undefined) delete process.env.AUTH_SECRET
      else process.env.AUTH_SECRET = prevAuthSecret
    }
  }

  // 51. One-time Admin-authorized recovery for existing yahianaim account
  {
    __resetLocalQuotaStoreForTests()
    __resetMemUsersForTests()
    const prevAuthSecret = process.env.AUTH_SECRET
    process.env.AUTH_SECRET = 'test-auth-secret-recovery-51-minimum-32-chars'
    try {
      // Simulate existing yahianaim account with unknown password + existing CV quota usage
      const existingCreate = await userLoginPost(
        new NextRequest('http://localhost/api/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-vercel-forwarded-for': '198.51.100.81' },
          body: JSON.stringify({ username: 'Yahia Naim', email: 'yahia_rec@example.com', password: 'UnknownOldPassword1!', mode: 'signup' }),
        })
      )
      const oldCookie = (existingCreate.headers.get('set-cookie') || '').match(/aihunt_user=[^;]+/)?.[0] ?? ''
      const oldVisitor = resolveVisitorIdentity(
        new NextRequest('http://localhost/api/chat/cv', { headers: { cookie: oldCookie } })
      )
      await reserveCvMonthlyQuota(oldVisitor, new Date('2026-11-20T12:00:00Z'))

      // Unauthenticated recovery must return 401 and leave password unchanged
      const unauthGet = await recoverGet(new NextRequest('http://localhost/api/admin/recover-account'))
      const unauthPost = await recoverPost(
        new NextRequest('http://localhost/api/admin/recover-account', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-vercel-forwarded-for': '198.51.100.82' },
          body: JSON.stringify({ password: 'NewRecoveredPass99' }),
        })
      )
      const unauthBody = (await unauthPost.json()) as { error?: string }

      // Sign in with old password still works
      const oldLoginStillWorks = await userLoginPost(
        new NextRequest('http://localhost/api/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-vercel-forwarded-for': '198.51.100.83' },
          body: JSON.stringify({ username: 'yahianaim', password: 'UnknownOldPassword1!', mode: 'signin' }),
        })
      )

      const adminJwt = await signAdminJwt()
      const adminCookie = `${ADMIN_COOKIE}=${adminJwt}`

      // Cross-site CSRF attempt rejected even with admin cookie
      const csrfRes = await recoverPost(
        new NextRequest('http://localhost/api/admin/recover-account', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            cookie: adminCookie,
            'sec-fetch-site': 'cross-site',
            'x-vercel-forwarded-for': '198.51.100.84',
          },
          body: JSON.stringify({ password: 'NewRecoveredPass99' }),
        })
      )

      const statusBefore = await recoverGet(
        new NextRequest('http://localhost/api/admin/recover-account', {
          headers: { cookie: adminCookie },
        })
      )
      const statusBeforeBody = (await statusBefore.json()) as { used?: boolean }

      // Valid one-time admin recovery succeeds
      const recoverRes = await recoverPost(
        new NextRequest('http://localhost/api/admin/recover-account', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            cookie: adminCookie,
            'x-vercel-forwarded-for': '198.51.100.85',
          },
          body: JSON.stringify({ password: 'NewRecoveredPass99' }),
        })
      )
      const recoverBody = (await recoverRes.json()) as {
        ok?: boolean
        user?: { username: string; displayName: string }
      }
      const recoveredCookie = (recoverRes.headers.get('set-cookie') || '').match(/aihunt_user=[^;]+/)?.[0] ?? ''

      // Replay must be rejected (409)
      const replayRes = await recoverPost(
        new NextRequest('http://localhost/api/admin/recover-account', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            cookie: adminCookie,
            'x-vercel-forwarded-for': '198.51.100.86',
          },
          body: JSON.stringify({ password: 'AnotherPassword123' }),
        })
      )

      const statusAfter = await recoverGet(
        new NextRequest('http://localhost/api/admin/recover-account', {
          headers: { cookie: adminCookie },
        })
      )
      const statusAfterBody = (await statusAfter.json()) as { used?: boolean }

      // New password works and preserves displayName + CV quota
      const newLogin = await userLoginPost(
        new NextRequest('http://localhost/api/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-vercel-forwarded-for': '198.51.100.87' },
          body: JSON.stringify({ username: 'Yahia Naim', password: 'NewRecoveredPass99', mode: 'signin' }),
        })
      )
      const newLoginBody = (await newLogin.json()) as { user?: { username: string; displayName: string } }
      const recoveredVisitor = resolveVisitorIdentity(
        new NextRequest('http://localhost/api/chat/cv', { headers: { cookie: recoveredCookie } })
      )
      const quotaAfter = await getCvMonthlyQuotaStatus(recoveredVisitor, new Date('2026-11-20T12:00:00Z'))

      check(
        'admin-recovery: 401 unauth, 403 CSRF, one-time 200 preserving displayName+quota, 409 replay',
        unauthGet.status === 401 &&
          unauthPost.status === 401 &&
          Boolean(unauthBody.error?.includes('Admin login')) &&
          oldLoginStillWorks.status === 200 &&
          csrfRes.status === 403 &&
          statusBefore.status === 200 &&
          statusBeforeBody.used === false &&
          recoverRes.status === 200 &&
          recoverBody.ok === true &&
          recoverBody.user?.username === 'yahianaim' &&
          recoverBody.user?.displayName === 'Yahia Naim' &&
          !('passwordHash' in recoverBody) &&
          !('salt' in recoverBody) &&
          recoveredCookie.startsWith('aihunt_user=') &&
          replayRes.status === 409 &&
          statusAfterBody.used === true &&
          newLogin.status === 200 &&
          newLoginBody.user?.displayName === 'Yahia Naim' &&
          quotaAfter.ok &&
          quotaAfter.status.used === 1,
        {
          unauthGet: unauthGet.status,
          unauthPost: unauthPost.status,
          csrfRes: csrfRes.status,
          statusBeforeBody,
          recoverStatus: recoverRes.status,
          recoverBody,
          replayStatus: replayRes.status,
          statusAfterBody,
          newLoginStatus: newLogin.status,
          newLoginBody,
          quotaAfter,
        }
      )
    } finally {
      __resetLocalQuotaStoreForTests()
      __resetMemUsersForTests()
      if (prevAuthSecret === undefined) delete process.env.AUTH_SECRET
      else process.env.AUTH_SECRET = prevAuthSecret
    }
  }

  // 52. Public profile never renders Admin controls; /admin/dashboard & APIs require valid aihunt_admin JWT
  {
    __resetLocalQuotaStoreForTests()
    __resetMemUsersForTests()
    const prevAuthSecret = process.env.AUTH_SECRET
    process.env.AUTH_SECRET = 'test-auth-secret-profile-ui-52-min-32'
    try {
      const profileViewSrc = readFileSync(
        join(process.cwd(), 'components/profile/ProfileView.tsx'),
        'utf8'
      )
      const dashboardSrc = readFileSync(
        join(process.cwd(), 'app/admin/dashboard/page.tsx'),
        'utf8'
      )
      const loginFormSrc = readFileSync(
        join(process.cwd(), 'components/auth/AdminLoginForm.tsx'),
        'utf8'
      )
      const publicProfileClean =
        !profileViewSrc.includes('AdminBadge') && !profileViewSrc.includes('/admin/')
      const dashboardProtected =
        dashboardSrc.includes("export const dynamic = 'force-dynamic'") &&
        dashboardSrc.includes('verifyAdminJwt') &&
        dashboardSrc.includes("redirect('/admin/login')")
      const loginRedirectsToDashboard =
        loginFormSrc.includes("router.replace('/admin/dashboard')") &&
        !loginFormSrc.includes('/profile/yahianaim')

      // Unauthenticated visitor gets 401 on all Admin endpoints
      const [sRes, lRes, rGetRes, rPostRes] = await Promise.all([
        signupsGet(new NextRequest('http://localhost/api/admin/signups')),
        chatLockGet(new NextRequest('http://localhost/api/admin/chat-lock')),
        recoverGet(new NextRequest('http://localhost/api/admin/recover-account')),
        recoverPost(
          new NextRequest('http://localhost/api/admin/recover-account', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-vercel-forwarded-for': '198.51.100.91' },
            body: JSON.stringify({ password: 'AttemptWithoutAdmin1' }),
          })
        ),
      ])

      // Admin authenticated via aihunt_admin unlocks dashboard APIs; logout clears aihunt_admin
      const adminJwt = await signAdminJwt()
      const adminCookie = `${ADMIN_COOKIE}=${adminJwt}`
      const [sAuth, lAuth, rAuth] = await Promise.all([
        signupsGet(
          new NextRequest('http://localhost/api/admin/signups', { headers: { cookie: adminCookie } })
        ),
        chatLockGet(
          new NextRequest('http://localhost/api/admin/chat-lock', { headers: { cookie: adminCookie } })
        ),
        recoverGet(
          new NextRequest('http://localhost/api/admin/recover-account', { headers: { cookie: adminCookie } })
        ),
      ])
      const rAuthBody = (await rAuth.json()) as { used?: boolean }

      const logoutRes = await adminLogoutPost(
        new NextRequest('http://localhost/api/auth/admin-logout', { method: 'POST' })
      )
      const logoutSetCookie = logoutRes.headers.get('set-cookie') || ''
      const logoutClearsCookie =
        logoutRes.status === 200 &&
        logoutRes.headers.get('cache-control') === 'no-store' &&
        logoutSetCookie.includes(`${ADMIN_COOKIE}=`) &&
        logoutSetCookie.includes('Max-Age=0')

      check(
        'admin-dashboard: public profile clean, /admin/dashboard protected, login->dashboard, logout clears cookie',
        publicProfileClean &&
          dashboardProtected &&
          loginRedirectsToDashboard &&
          sRes.status === 401 &&
          lRes.status === 401 &&
          rGetRes.status === 401 &&
          rPostRes.status === 401 &&
          sAuth.status !== 401 &&
          (sAuth.status === 200 || sAuth.status === 503) &&
          lAuth.status === 200 &&
          rAuth.status === 200 &&
          rAuthBody.used === false &&
          logoutClearsCookie,
        {
          publicProfileClean,
          dashboardProtected,
          loginRedirectsToDashboard,
          unauthStatuses: [sRes.status, lRes.status, rGetRes.status, rPostRes.status],
          authStatuses: [sAuth.status, lAuth.status, rAuth.status],
          rAuthBody,
          logoutClearsCookie,
        }
      )
    } finally {
      __resetLocalQuotaStoreForTests()
      __resetMemUsersForTests()
      if (prevAuthSecret === undefined) delete process.env.AUTH_SECRET
      else process.env.AUTH_SECRET = prevAuthSecret
    }
  }

  // 53. Private Admin UI: /api/admin/session rejects guests, ordinary/yahianaim user cookies, and expired admin JWTs
  {
    __resetLocalQuotaStoreForTests()
    __resetMemUsersForTests()
    const prevAuthSecret = process.env.AUTH_SECRET
    const testSecret = 'test-auth-secret-private-admin-53-min-32'
    process.env.AUTH_SECRET = testSecret
    try {
      const adminBadgeSrc = readFileSync(
        join(process.cwd(), 'components/profile/AdminBadge.tsx'),
        'utf8'
      )
      const hasNoUnauthAdminButton =
        !adminBadgeSrc.includes("status === 'auth'") &&
        !adminBadgeSrc.includes('title="Admin login"') &&
        adminBadgeSrc.includes("status === 'unauth'")

      // 1. Unauthenticated guest
      const guestSession = await adminSessionGet(
        new NextRequest('http://localhost/api/admin/session')
      )
      const guestBody = (await guestSession.json()) as { authenticated?: boolean }

      // 2. Ordinary user & user with username yahianaim (no aihunt_admin cookie)
      const userSignup = await userLoginPost(
        new NextRequest('http://localhost/api/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-vercel-forwarded-for': '198.51.100.95' },
          body: JSON.stringify({ username: 'Yahia Naim', email: 'yahia_priv@example.com', password: 'UserOnlyPass1!', mode: 'signup' }),
        })
      )
      const userCookie =
        (userSignup.headers.get('set-cookie') || '').match(/aihunt_user=[^;]+/)?.[0] ?? ''
      const userSession = await adminSessionGet(
        new NextRequest('http://localhost/api/admin/session', {
          headers: { cookie: userCookie },
        })
      )
      const userSessionBody = (await userSession.json()) as { authenticated?: boolean }
      const userRecoverRes = await recoverGet(
        new NextRequest('http://localhost/api/admin/recover-account', {
          headers: { cookie: userCookie },
        })
      )

      // 3. Valid authenticated Admin
      const adminJwt = await signAdminJwt()
      const adminCookie = `${ADMIN_COOKIE}=${adminJwt}`
      const adminSession = await adminSessionGet(
        new NextRequest('http://localhost/api/admin/session', {
          headers: { cookie: adminCookie },
        })
      )
      const adminSessionBody = (await adminSession.json()) as { authenticated?: boolean }

      // 4. Expired Admin JWT
      const expiredJwt = await new SignJWT({ role: 'admin', name: 'Yahia Naim' })
        .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
        .setSubject('yahia-naim')
        .setIssuedAt(Math.floor(Date.now() / 1000) - 3600)
        .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
        .sign(new TextEncoder().encode(testSecret))
      const expiredCookie = `${ADMIN_COOKIE}=${expiredJwt}`
      const expiredSession = await adminSessionGet(
        new NextRequest('http://localhost/api/admin/session', {
          headers: { cookie: expiredCookie },
        })
      )
      const expiredBody = (await expiredSession.json()) as { authenticated?: boolean }
      const expiredRecover = await recoverGet(
        new NextRequest('http://localhost/api/admin/recover-account', {
          headers: { cookie: expiredCookie },
        })
      )

      check(
        'private-admin-ui: no unauth Admin button, session false for guest/user/expired, true for valid admin',
        hasNoUnauthAdminButton &&
          guestSession.status === 200 &&
          guestBody.authenticated === false &&
          userSession.status === 200 &&
          userSessionBody.authenticated === false &&
          userRecoverRes.status === 401 &&
          adminSession.status === 200 &&
          adminSessionBody.authenticated === true &&
          expiredSession.status === 200 &&
          expiredBody.authenticated === false &&
          expiredRecover.status === 401,
        {
          hasNoUnauthAdminButton,
          guestBody,
          userSessionBody,
          userRecoverStatus: userRecoverRes.status,
          adminSessionBody,
          expiredBody,
          expiredRecoverStatus: expiredRecover.status,
        }
      )
    } finally {
      __resetLocalQuotaStoreForTests()
      __resetMemUsersForTests()
      if (prevAuthSecret === undefined) delete process.env.AUTH_SECRET
      else process.env.AUTH_SECRET = prevAuthSecret
    }
  }

  // 54. Regular user login -> logout -> refresh (/api/auth/me returns null) -> repeated logout
  {
    __resetLocalQuotaStoreForTests()
    __resetMemUsersForTests()
    const prevAuthSecret = process.env.AUTH_SECRET
    process.env.AUTH_SECRET = 'test-auth-secret-user-logout-54-min-32'
    try {
      const signupRes = await userLoginPost(
        new NextRequest('http://localhost/api/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-vercel-forwarded-for': '198.51.100.99' },
          body: JSON.stringify({ username: 'Regular User', email: 'regular_user@example.com', password: 'RegularPass123!', mode: 'signup' }),
        })
      )
      const userCookie =
        (signupRes.headers.get('set-cookie') || '').match(/aihunt_user=[^;]+/)?.[0] ?? ''

      const meBefore = await userMeGet(
        new Request('http://localhost/api/auth/me', { headers: { cookie: userCookie } })
      )
      const meBeforeBody = (await meBefore.json()) as { user: { username: string } | null }

      const logout1 = await userLogoutPost(
        new NextRequest('http://localhost/api/auth/logout', {
          method: 'POST',
          headers: { origin: 'http://localhost', host: 'localhost' },
        })
      )
      const setCookie1 = logout1.headers.get('set-cookie') || ''
      const logout2 = await userLogoutPost(
        new NextRequest('http://localhost/api/auth/logout', {
          method: 'POST',
          headers: { origin: 'http://localhost', host: 'localhost' },
        })
      )
      const setCookie2 = logout2.headers.get('set-cookie') || ''

      // Simulate browser refresh after cookie expiration (empty aihunt_user= or omitted cookie)
      const meAfterCleared = await userMeGet(
        new Request('http://localhost/api/auth/me', { headers: { cookie: 'aihunt_user=' } })
      )
      const meAfterClearedBody = (await meAfterCleared.json()) as { user: unknown }

      const meAfterNoCookie = await userMeGet(new Request('http://localhost/api/auth/me'))
      const meAfterNoCookieBody = (await meAfterNoCookie.json()) as { user: unknown }

      check(
        'user-logout-cycle: login -> logout clears cookie with Max-Age=0+Expires -> /api/auth/me null -> repeat logout ok',
        signupRes.status === 200 &&
          meBeforeBody.user?.username === 'regularuser' &&
          logout1.status === 200 &&
          logout1.headers.get('cache-control') === 'no-store' &&
          setCookie1.includes('aihunt_user=') &&
          setCookie1.includes('Max-Age=0') &&
          setCookie1.includes('Expires=Thu, 01 Jan 1970 00:00:00 GMT') &&
          setCookie1.includes('HttpOnly') &&
          setCookie1.includes('SameSite=Lax') &&
          logout2.status === 200 &&
          setCookie2.includes('Max-Age=0') &&
          meAfterCleared.headers.get('cache-control') === 'no-store' &&
          meAfterClearedBody.user === null &&
          meAfterNoCookieBody.user === null,
        {
          meBeforeBody,
          setCookie1,
          setCookie2,
          meAfterClearedBody,
          meAfterNoCookieBody,
        }
      )
    } finally {
      __resetLocalQuotaStoreForTests()
      __resetMemUsersForTests()
      if (prevAuthSecret === undefined) delete process.env.AUTH_SECRET
      else process.env.AUTH_SECRET = prevAuthSecret
    }
  }

  // 55. Admin Dashboard & Users APIs: 401 unauth/user-only, 200 admin, real metrics, no PII/secrets, no fabricated history
  {
    __resetLocalQuotaStoreForTests()
    __resetMemUsersForTests()
    __resetAdminMetricsForTests()
    const prevAuthSecret = process.env.AUTH_SECRET
    process.env.AUTH_SECRET = 'test-auth-secret-dashboard-55-min-32'
    try {
      const signupRes = await userLoginPost(
        new NextRequest('http://localhost/api/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-vercel-forwarded-for': '198.51.100.105' },
          body: JSON.stringify({ username: 'Dash Test User', email: 'dash_test@example.com', password: 'DashUserPass1!', mode: 'signup' }),
        })
      )
      const userCookie =
        (signupRes.headers.get('set-cookie') || '').match(/aihunt_user=[^;]+/)?.[0] ?? ''

      // Unauthenticated & regular user attempts -> 401 + no-store
      const [unauthDash, userDash, unauthUsers, userUsers] = await Promise.all([
        adminDashboardGet(new NextRequest('http://localhost/api/admin/dashboard?range=7d')),
        adminDashboardGet(
          new NextRequest('http://localhost/api/admin/dashboard?range=7d', {
            headers: { cookie: userCookie },
          })
        ),
        adminUsersGet(new NextRequest('http://localhost/api/admin/users')),
        adminUsersGet(
          new NextRequest('http://localhost/api/admin/users', { headers: { cookie: userCookie } })
        ),
      ])

      // Record real events
      await recordAdminMetric('chat_ok', 2)
      await recordAdminMetric('rl_429', 1)
      await recordAdminMetric('bot_403', 1)

      const adminJwt = await signAdminJwt()
      const adminCookie = `${ADMIN_COOKIE}=${adminJwt}`
      const dashRes = await adminDashboardGet(
        new NextRequest('http://localhost/api/admin/dashboard?range=7d', {
          headers: { cookie: adminCookie },
        })
      )
      const dashBody = (await dashRes.json()) as {
        overview: {
          previousTotals: unknown
          totals: { signups: number; chatOk: number; rl429: number; bot403: number; adminUnauth: number }
        }
        content: { counts: { total: number } }
        infrastructure: { vercel: { billingApiConnected: boolean; billingNote: string } }
      }
      const usersRes = await adminUsersGet(
        new NextRequest('http://localhost/api/admin/users?q=dash&page=1&limit=10', {
          headers: { cookie: adminCookie },
        })
      )
      const usersRaw = await usersRes.text()
      const usersBody = JSON.parse(usersRaw) as {
        users: Array<{ username: string; displayName: string; cvUsedThisMonth: number }>
        total: number
      }

      const noSensitiveFields =
        !usersRaw.includes('passwordHash') &&
        !usersRaw.includes('salt') &&
        !usersRaw.includes('198.51.100')

      check(
        'admin-dashboard-api: 401 unauth/user, 200 admin, real metrics, no fabricated prevTotals, zero PII/secrets',
        unauthDash.status === 401 &&
          userDash.status === 401 &&
          unauthUsers.status === 401 &&
          userUsers.status === 401 &&
          dashRes.status === 200 &&
          dashRes.headers.get('cache-control') === 'no-store' &&
          dashBody.overview.previousTotals === null &&
          dashBody.overview.totals.signups >= 1 &&
          dashBody.overview.totals.chatOk === 2 &&
          dashBody.overview.totals.rl429 === 1 &&
          dashBody.overview.totals.bot403 === 1 &&
          dashBody.overview.totals.adminUnauth >= 4 &&
          dashBody.content.counts.total > 0 &&
          dashBody.infrastructure.vercel.billingNote.includes('Not connected') &&
          usersRes.status === 200 &&
          usersRes.headers.get('cache-control') === 'no-store' &&
          usersBody.users.some((u) => u.username === 'dashtestuser') &&
          noSensitiveFields,
        {
          unauthStatuses: [unauthDash.status, userDash.status, unauthUsers.status, userUsers.status],
          dashTotals: dashBody.overview?.totals,
          previousTotals: dashBody.overview?.previousTotals,
          usersCount: usersBody.total,
          noSensitiveFields,
        }
      )
    } finally {
      __resetLocalQuotaStoreForTests()
      __resetMemUsersForTests()
      __resetAdminMetricsForTests()
      if (prevAuthSecret === undefined) delete process.env.AUTH_SECRET
      else process.env.AUTH_SECRET = prevAuthSecret
    }
  }

  // Test: Global monthly CV quota (default 500) caps total monthly CVs across all users/IPs & refunds cleanly
  {
    __resetLocalQuotaStoreForTests()
    const prevGlobalCv = process.env.CV_GLOBAL_MONTHLY_LIMIT
    process.env.CV_GLOBAL_MONTHLY_LIMIT = '1'
    try {
      const now = new Date('2026-11-14T12:00:00Z')
      const userA = resolveVisitorIdentity(new Request('http://localhost/api/chat/cv', { headers: { 'x-vercel-forwarded-for': '198.51.100.201' } }))
      const userB = resolveVisitorIdentity(new Request('http://localhost/api/chat/cv', { headers: { 'x-vercel-forwarded-for': '198.51.100.202' } }))

      const r1 = await reserveCvMonthlyQuota(userA, now)
      const r2Blocked = await reserveCvMonthlyQuota(userB, now)
      const refunded = r1.ok ? await refundCvMonthlyQuota(userA, r1.reservationId, now) : false
      const r3AfterRefund = await reserveCvMonthlyQuota(userB, now)

      check(
        'cv-global-monthly: caps total monthly CVs across distinct visitors & refunds cleanly',
        r1.ok === true &&
          r2Blocked.ok === false &&
          !r2Blocked.unavailable &&
          Boolean(r2Blocked.failedKey?.endsWith(':global')) &&
          refunded === true &&
          r3AfterRefund.ok === true,
        { r1Ok: r1.ok, r2Blocked, refunded, r3Ok: r3AfterRefund.ok }
      )
    } finally {
      __resetLocalQuotaStoreForTests()
      if (prevGlobalCv === undefined) delete process.env.CV_GLOBAL_MONTHLY_LIMIT
      else process.env.CV_GLOBAL_MONTHLY_LIMIT = prevGlobalCv
    }
  }

  // Test: Bonus CV credits (+10 pack) increases a signed-in user's monthly CV quota
  {
    __resetLocalQuotaStoreForTests()
    try {
      const now = new Date('2026-11-14T12:00:00Z')
      const { hmacIdentifier } = await import('../lib/server/visitor')
      const userIdentity = {
        ipHash: hmacIdentifier('ip', '198.51.100.210'),
        deviceHash: hmacIdentifier('usr', 'bonususer'),
        rawDeviceId: 'bonususer',
        cookieTokenToSet: null,
      }

      for (let i = 0; i < 3; i++) {
        await reserveCvMonthlyQuota(userIdentity, now)
      }
      const blockedAtBase = await reserveCvMonthlyQuota(userIdentity, now)
      const granted = await grantCvBonusCredits('bonususer', 10, now)
      const statusAfterGrant = await getCvMonthlyQuotaStatus(userIdentity, now)
      const allowedAfterGrant = await reserveCvMonthlyQuota(userIdentity, now)

      check(
        'cv-bonus-credits: granting +10 credits unlocks 10 more CV generations for the user',
        blockedAtBase.ok === false &&
          granted.ok === true &&
          granted.totalBonus === 10 &&
          statusAfterGrant.ok === true &&
          statusAfterGrant.status.limit === 13 &&
          statusAfterGrant.status.remaining === 10 &&
          allowedAfterGrant.ok === true &&
          allowedAfterGrant.remaining === 9,
        {
          blockedAtBaseOk: blockedAtBase.ok,
          granted,
          statusAfterGrant: statusAfterGrant.ok ? statusAfterGrant.status : null,
          allowedAfterGrant,
        }
      )
    } finally {
      __resetLocalQuotaStoreForTests()
    }
  }

  // Test: CV credit request creates a pending notification without auto-granting credits; only admin approval grants +10
  {
    __resetLocalQuotaStoreForTests()
    try {
      const now = new Date()
      const { hmacIdentifier } = await import('../lib/server/visitor')
      const { signUserSessionToken, USER_COOKIE } = await import('../lib/server/user-session')
      const { signAdminJwt, ADMIN_COOKIE } = await import('../lib/server/auth')
      const { POST: creditRequestPost } = await import('../app/api/cv-credit-request/route')
      const { GET: adminCreditReqsGet, POST: adminCreditReqsPost } = await import(
        '../app/api/admin/cv-credit-requests/route'
      )

      const userIdentity = {
        ipHash: hmacIdentifier('ip', '198.51.100.222'),
        deviceHash: hmacIdentifier('usr', 'manualcredituser'),
        rawDeviceId: 'manualcredituser',
        cookieTokenToSet: null,
      }
      for (let i = 0; i < 3; i++) {
        await reserveCvMonthlyQuota(userIdentity, now)
      }

      // Unauthenticated request rejected with 401
      const unauthReq = await creditRequestPost(
        new NextRequest('http://localhost/api/cv-credit-request', {
          method: 'POST',
          headers: { 'x-vercel-forwarded-for': '198.51.100.222' },
        })
      )

      // Non-multipart request without receipt MUST be rejected (400) to prevent receipt bypass
      const userToken = signUserSessionToken('manualcredituser')
      const noReceiptReq = await creditRequestPost(
        new NextRequest('http://localhost/api/cv-credit-request', {
          method: 'POST',
          headers: {
            'x-vercel-forwarded-for': '198.51.100.222',
            cookie: `${USER_COOKIE}=${userToken}`,
          },
        })
      )

      // Signed-in user uploads a real payment receipt for the $5 pack (+5 ATS CVs + 1 Portfolio)
      const userReq = await creditRequestPost(
        new NextRequest('http://localhost/api/cv-credit-request', {
          method: 'POST',
          headers: {
            'x-vercel-forwarded-for': '198.51.100.222',
            cookie: `${USER_COOKIE}=${userToken}`,
          },
          body: makeFakePngForm({ note: 'Paid $5 pack' }),
        })
      )
      const userReqBody = (await userReq.json()) as { ok?: boolean; id?: string }

      // Credits MUST NOT be granted automatically
      const statusBeforeAdmin = await getCvMonthlyQuotaStatus(userIdentity, now)

      // Admin sees the pending request on the dashboard
      const adminToken = await signAdminJwt()
      const adminListRes = await adminCreditReqsGet(
        new NextRequest('http://localhost/api/admin/cv-credit-requests', {
          headers: { cookie: `${ADMIN_COOKIE}=${adminToken}` },
        })
      )
      const adminListBody = (await adminListRes.json()) as {
        requests?: Array<{ id: string; username: string | null; status: string }>
      }
      const pendingItem = adminListBody.requests?.find((r) => r.id === userReqBody.id)

      // Admin manually approves the request from the dashboard
      const approveRes = await adminCreditReqsPost(
        new NextRequest('http://localhost/api/admin/cv-credit-requests', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            cookie: `${ADMIN_COOKIE}=${adminToken}`,
          },
          body: JSON.stringify({ id: userReqBody.id, action: 'approve' }),
        })
      )
      const approveBody = (await approveRes.json()) as {
        ok?: boolean
        request?: { id: string; status: string }
      }

      // Now user has +5 ATS CV credits (3 base + 5 = 8 total, 5 remaining)
      const statusAfterAdmin = await getCvMonthlyQuotaStatus(userIdentity, now)

      // Test receipt upload (valid PNG + spoofed executable) and admin receipt download
      const { GET: adminReceiptGet } = await import('../app/api/admin/cv-credit-requests/receipt/route')
      const receiptUploadRes = await creditRequestPost(
        new NextRequest('http://localhost/api/cv-credit-request', {
          method: 'POST',
          headers: {
            'x-vercel-forwarded-for': '198.51.100.223',
            cookie: `${USER_COOKIE}=${userToken}`,
          },
          body: makeFakePngForm({ note: 'Paid to 0625889397' }),
        })
      )
      const receiptUploadBody = (await receiptUploadRes.json()) as { ok?: boolean; id?: string }

      const spoofForm = new FormData()
      spoofForm.append('receipt', new File([Buffer.from('not-a-real-image-at-all')], 'evil.png', { type: 'image/png' }))
      const spoofRes = await creditRequestPost(
        new NextRequest('http://localhost/api/cv-credit-request', {
          method: 'POST',
          headers: {
            'x-vercel-forwarded-for': '198.51.100.224',
            cookie: `${USER_COOKIE}=${userToken}`,
          },
          body: spoofForm,
        })
      )

      const unauthReceiptGet = await adminReceiptGet(
        new NextRequest(`http://localhost/api/admin/cv-credit-requests/receipt?id=${receiptUploadBody.id || ''}`)
      )
      const authReceiptGet = await adminReceiptGet(
        new NextRequest(`http://localhost/api/admin/cv-credit-requests/receipt?id=${receiptUploadBody.id || ''}`, {
          headers: { cookie: `${ADMIN_COOKIE}=${adminToken}` },
        })
      )

      check(
        'cv-credit-request: receipt required (no JSON bypass), manual admin approval required & receipt verified',
        unauthReq.status === 401 &&
          noReceiptReq.status === 400 &&
          userReq.status === 200 &&
          userReqBody.ok === true &&
          typeof userReqBody.id === 'string' &&
          statusBeforeAdmin.ok === true &&
          statusBeforeAdmin.status.remaining === 0 &&
          statusBeforeAdmin.status.limit === 3 &&
          adminListRes.status === 200 &&
          pendingItem?.username === 'manualcredituser' &&
          pendingItem?.status === 'pending' &&
          approveRes.status === 200 &&
          approveBody.ok === true &&
          approveBody.request?.status === 'approved' &&
          statusAfterAdmin.ok === true &&
          statusAfterAdmin.status.limit === 8 &&
          statusAfterAdmin.status.remaining === 5 &&
          receiptUploadRes.status === 200 &&
          receiptUploadBody.ok === true &&
          spoofRes.status === 415 &&
          unauthReceiptGet.status === 401 &&
          authReceiptGet.status === 200 &&
          authReceiptGet.headers.get('content-type') === 'image/png',
        {
          unauthStatus: unauthReq.status,
          noReceiptStatus: noReceiptReq.status,
          userReqStatus: userReq.status,
          statusBeforeAdmin: statusBeforeAdmin.ok ? statusBeforeAdmin.status : null,
          pendingItem,
          approveBody,
          statusAfterAdmin: statusAfterAdmin.ok ? statusAfterAdmin.status : null,
          receiptUploadStatus: receiptUploadRes.status,
          spoofStatus: spoofRes.status,
          unauthReceiptStatus: unauthReceiptGet.status,
          authReceiptStatus: authReceiptGet.status,
        }
      )
    } finally {
      __resetLocalQuotaStoreForTests()
    }
  }

  // Test: User can buy/request CV credits at most 3 times per UTC month
  {
    __resetLocalQuotaStoreForTests()
    try {
      const { signUserSessionToken, USER_COOKIE } = await import('../lib/server/user-session')
      const { signAdminJwt, ADMIN_COOKIE } = await import('../lib/server/auth')
      const { GET: creditReqGet, POST: creditReqPost } = await import('../app/api/cv-credit-request/route')
      const { POST: adminCreditReqsPost } = await import('../app/api/admin/cv-credit-requests/route')

      const userToken = signUserSessionToken('limitbuyuser')
      const adminToken = await signAdminJwt()

      const statuses: number[] = []
      for (let i = 0; i < 3; i++) {
        const res = await creditReqPost(
          new NextRequest('http://localhost/api/cv-credit-request', {
            method: 'POST',
            headers: {
              'x-vercel-forwarded-for': `198.51.100.${230 + i}`,
              cookie: `${USER_COOKIE}=${userToken}`,
            },
            body: makeFakePngForm({ note: `Pack #${i + 1}` }),
          })
        )
        statuses.push(res.status)
        const body = (await res.json()) as { id?: string }
        if (body.id) {
          await adminCreditReqsPost(
            new NextRequest('http://localhost/api/admin/cv-credit-requests', {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                cookie: `${ADMIN_COOKIE}=${adminToken}`,
              },
              body: JSON.stringify({ id: body.id, action: 'approve' }),
            })
          )
        }
      }

      const fourthRes = await creditReqPost(
        new NextRequest('http://localhost/api/cv-credit-request', {
          method: 'POST',
          headers: {
            'x-vercel-forwarded-for': '198.51.100.235',
            cookie: `${USER_COOKIE}=${userToken}`,
          },
          body: makeFakePngForm({ note: 'Pack #4 should 429' }),
        })
      )

      const statusRes = await creditReqGet(
        new NextRequest('http://localhost/api/cv-credit-request', {
          headers: { cookie: `${USER_COOKIE}=${userToken}` },
        })
      )
      const statusBody = (await statusRes.json()) as {
        ok?: boolean
        limit?: number
        used?: number
        remaining?: number
      }

      check(
        'cv-credit-request: enforces max 3 credit purchases per month per user',
        statuses.every((s) => s === 200) &&
          fourthRes.status === 429 &&
          statusRes.status === 200 &&
          statusBody.limit === 3 &&
          statusBody.used === 3 &&
          statusBody.remaining === 0,
        { statuses, fourthStatus: fourthRes.status, statusBody }
      )
    } finally {
      __resetLocalQuotaStoreForTests()
    }
  }

  // Test: Cross-device chat & CV document sync (/api/chat/history): incremental PATCH, ETag 304, concurrent merge, gzip & size guard
  {
    const { __resetChatSyncForTests } = await import('../lib/server/chat-sync')
    __resetChatSyncForTests()
    try {
      const { signUserSessionToken, USER_COOKIE } = await import('../lib/server/user-session')
      const { GET: historyGet, PUT: historyPut, PATCH: historyPatch } = await import(
        '../app/api/chat/history/route'
      )

      const unauthGet = await historyGet(new NextRequest('http://localhost/api/chat/history'))
      const userToken = signUserSessionToken('syncuser')

      const crossSitePut = await historyPut(
        new NextRequest('http://localhost/api/chat/history', {
          method: 'PUT',
          headers: {
            'content-type': 'application/json',
            'sec-fetch-site': 'cross-site',
            cookie: `${USER_COOKIE}=${userToken}`,
          },
          body: JSON.stringify({ sessions: [], docs: [], activeId: 'greet' }),
        })
      )

      // Initial PUT from Device A (rev becomes 1)
      const putRes = await historyPut(
        new NextRequest('http://localhost/api/chat/history', {
          method: 'PUT',
          headers: {
            'content-type': 'application/json',
            'x-vercel-forwarded-for': '198.51.100.240',
            cookie: `${USER_COOKIE}=${userToken}`,
          },
          body: JSON.stringify({
            activeId: 's1',
            sessions: [
              {
                id: 's1',
                title: 'ATS CV',
                updatedAt: 1700000000000,
                messages: [
                  { role: 'user', content: 'Create my ATS CV' },
                  { role: 'assistant', content: 'Here is your ATS CV.' },
                ],
              },
            ],
            docs: [
              {
                id: 'd1',
                title: 'ATS CV',
                body: '# John Doe',
                createdAt: 1700000000000,
              },
            ],
          }),
        })
      )
      const putBody = (await putRes.json()) as { ok?: boolean; rev?: number }

      // GET returns rev=1 and ETag "1"
      const getRes = await historyGet(
        new NextRequest('http://localhost/api/chat/history', {
          headers: { cookie: `${USER_COOKIE}=${userToken}` },
        })
      )
      const getBody = (await getRes.json()) as {
        ok?: boolean
        rev?: number
        activeId?: string
        sessions?: Array<{ id: string }>
        docs?: Array<{ id: string; body: string }>
      }

      // Conditional GET with matching ETag returns 304 Not Modified
      const get304 = await historyGet(
        new NextRequest('http://localhost/api/chat/history', {
          headers: {
            cookie: `${USER_COOKIE}=${userToken}`,
            'if-none-match': getRes.headers.get('etag') || '"1"',
          },
        })
      )

      // Incremental PATCH from Device B on rev=1 -> rev=2
      const patchB = await historyPatch(
        new NextRequest('http://localhost/api/chat/history', {
          method: 'PATCH',
          headers: {
            'content-type': 'application/json',
            'x-vercel-forwarded-for': '198.51.100.241',
            cookie: `${USER_COOKIE}=${userToken}`,
          },
          body: JSON.stringify({
            baseRev: 1,
            upsertSessions: [
              {
                id: 's2',
                title: 'Phone Chat',
                updatedAt: 1700000005000,
                messages: [{ role: 'user', content: 'From phone' }],
              },
            ],
          }),
        })
      )
      const patchBBody = (await patchB.json()) as { ok?: boolean; rev?: number; merged?: boolean }

      // Concurrent PATCH from Device A still using stale baseRev=1 -> merges safely instead of overwriting s2!
      const patchAStale = await historyPatch(
        new NextRequest('http://localhost/api/chat/history', {
          method: 'PATCH',
          headers: {
            'content-type': 'application/json',
            'x-vercel-forwarded-for': '198.51.100.242',
            cookie: `${USER_COOKIE}=${userToken}`,
          },
          body: JSON.stringify({
            baseRev: 1,
            upsertDocs: [
              {
                id: 'd2',
                title: 'Laptop Roadmap',
                body: '# Roadmap from laptop',
                createdAt: 1700000006000,
              },
            ],
          }),
        })
      )
      const patchABody = (await patchAStale.json()) as {
        ok?: boolean
        rev?: number
        merged?: boolean
        history?: { sessions?: Array<{ id: string }>; docs?: Array<{ id: string }> }
      }

      // Oversized payload (> 1 MB) rejected with 400
      const oversizedPut = await historyPut(
        new NextRequest('http://localhost/api/chat/history', {
          method: 'PUT',
          headers: {
            'content-type': 'application/json',
            'x-vercel-forwarded-for': '198.51.100.243',
            cookie: `${USER_COOKIE}=${userToken}`,
          },
          body: JSON.stringify({
            activeId: 's1',
            sessions: Array.from({ length: 20 }, (_, i) => ({
              id: `big-${i}`,
              title: 'Big',
              updatedAt: 1700000000000,
              messages: [{ role: 'user', content: 'x'.repeat(58_000) }],
            })),
            docs: [],
          }),
        })
      )

      check(
        'chat-sync: auth, 304 ETag, incremental PATCH, concurrent merge, and oversized payload guard',
        unauthGet.status === 401 &&
          crossSitePut.status === 403 &&
          putRes.status === 200 &&
          putBody.rev === 1 &&
          getRes.status === 200 &&
          getBody.ok === true &&
          getBody.rev === 1 &&
          getBody.activeId === 's1' &&
          getBody.sessions?.[0]?.id === 's1' &&
          getBody.docs?.[0]?.id === 'd1' &&
          get304.status === 304 &&
          patchB.status === 200 &&
          patchBBody.rev === 2 &&
          patchBBody.merged === false &&
          patchAStale.status === 200 &&
          patchABody.rev === 3 &&
          patchABody.merged === true &&
          (patchABody.history?.sessions?.some((s) => s.id === 's2') ?? false) &&
          (patchABody.history?.docs?.some((d) => d.id === 'd2') ?? false) &&
          oversizedPut.status === 400,
        {
          unauthStatus: unauthGet.status,
          crossSiteStatus: crossSitePut.status,
          putBody,
          get304Status: get304.status,
          patchBBody,
          patchABody,
          oversizedStatus: oversizedPut.status,
        }
      )
    } finally {
      __resetChatSyncForTests()
    }
  }

  // ---------------------------------------------------------------------------
  // 24. Portfolio Generator ($3 payment flow, credits, template & storage)
  // ---------------------------------------------------------------------------
  {
    __resetLocalQuotaStoreForTests()
    const { signUserSessionToken, USER_COOKIE } = await import('../lib/server/user-session')
    const uname = 'portfoliouser1'
    const userToken = signUserSessionToken(uname)
    const adminJwt = await signAdminJwt()

    // Unauthenticated portfolio GET & POST return 401
    const unauthGet = await portfolioGet(new NextRequest('http://localhost/api/portfolio'))
    const unauthPost = await portfolioPost(
      new NextRequest('http://localhost/api/portfolio', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'user-agent': BROWSER_UA },
        body: JSON.stringify({ cvText: VALID_CV_TEXT }),
      })
    )
    check(
      'portfolio: unauthenticated GET & POST return 401',
      unauthGet.status === 401 && unauthPost.status === 401,
      { get: unauthGet.status, post: unauthPost.status }
    )

    // Without $3 credit, POST /api/portfolio returns 402 requiresPayment (when NVIDIA_API_KEY present or before AI call)
    const prevKey = process.env.NVIDIA_API_KEY
    process.env.NVIDIA_API_KEY = 'dummy-key-for-credit-gate-test'
    let unpaidPostStatus = 0
    let unpaidRequiresPayment = false
    try {
      const unpaidPost = await portfolioPost(
        new NextRequest('http://localhost/api/portfolio', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'user-agent': BROWSER_UA,
            'x-vercel-forwarded-for': '198.51.100.244',
            cookie: `${USER_COOKIE}=${userToken}`,
          },
          body: JSON.stringify({ cvText: VALID_CV_TEXT }),
        })
      )
      unpaidPostStatus = unpaidPost.status
      const unpaidBody = (await unpaidPost.json()) as { requiresPayment?: boolean }
      unpaidRequiresPayment = Boolean(unpaidBody.requiresPayment)
    } finally {
      if (prevKey === undefined) delete process.env.NVIDIA_API_KEY
      else process.env.NVIDIA_API_KEY = prevKey
    }
    check(
      'portfolio: unpaid user blocked with 402 requiresPayment=true',
      unpaidPostStatus === 402 && unpaidRequiresPayment,
      { unpaidPostStatus, unpaidRequiresPayment }
    )

    // Submit $3 portfolio receipt -> still 0 credits until admin approves -> approve grants 1 credit
    const pngReceipt = new File(
      [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])],
      'cih-3usd.png',
      { type: 'image/png' }
    )
    const reqForm = new FormData()
    reqForm.append('kind', 'portfolio')
    reqForm.append('receipt', pngReceipt)
    reqForm.append('note', '30 MAD CIH')
    const reqRes = await cvCreditReqPost(
      new NextRequest('http://localhost/api/cv-credit-request', {
        method: 'POST',
        headers: { 'x-vercel-forwarded-for': '198.51.100.244', cookie: `${USER_COOKIE}=${userToken}` },
        body: reqForm,
      })
    )
    const reqBody = (await reqRes.json()) as { ok?: boolean; id?: string; kind?: string }
    const creditsBefore = await getPortfolioCredits(uname)

    const approveRes = await adminCvCreditReqPost(
      new NextRequest('http://localhost/api/admin/cv-credit-requests', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: `${ADMIN_COOKIE}=${adminJwt}` },
        body: JSON.stringify({ id: reqBody.id, action: 'approve' }),
      })
    )
    const creditsAfter = await getPortfolioCredits(uname)
    const statusRes = await cvCreditReqGet(
      new NextRequest('http://localhost/api/cv-credit-request', {
        headers: { cookie: `${USER_COOKIE}=${userToken}` },
      })
    )
    const statusBody = (await statusRes.json()) as {
      portfolioCredits?: number
      latestPortfolioRequest?: { id?: string; status?: string } | null
    }
    const consume1 = await consumePortfolioCredit(uname)
    const consume2 = await consumePortfolioCredit(uname)
    check(
      'portfolio: $3 payment receipt requires admin approval, grants 1 credit, and consumes once',
      reqRes.status === 200 &&
        reqBody.kind === 'portfolio' &&
        creditsBefore === 0 &&
        approveRes.status === 200 &&
        creditsAfter === 1 &&
        statusBody.portfolioCredits === 1 &&
        statusBody.latestPortfolioRequest?.status === 'approved' &&
        consume1.ok === true &&
        consume1.remaining === 0 &&
        consume2.ok === false &&
        consume2.empty === true,
      { reqBody, creditsBefore, creditsAfter, statusBody, consume1, consume2 }
    )

    // Render template, inject photo, save & retrieve & raw-serve & delete
    const html = renderPortfolioHtml({
      fullName: 'Sara Benali',
      brandMark: 'SARA',
      roles: ['Full-Stack Developer', 'UI Engineer'],
      email: 'sara@example.com',
      githubUrl: 'https://github.com/sarabenali',
      aboutBullets: [
        { text: 'I build full-stack web apps with TypeScript and Next.js.', highlights: ['TypeScript', 'Next.js'] },
      ],
      experiences: [{ company: 'Acme Labs', role: 'SWE', meta: 'SWE · Casablanca · 1 yr', dates: '2025 - 2026' }],
      projects: [{ name: 'DevFlow', description: 'Workflow builder', tags: ['TypeScript', 'React'] }],
      skills: ['TypeScript', 'React', 'Next.js', 'Docker'],
      achievements: [{ title: '1st Place Hackathon', date: '2025', note: 'Built an AI copilot' }],
      vennLabels: ['Frontend', 'Backend', 'Design Systems', 'Product Thinking'],
    })
    const { getPublicPortfolioHtmlBySlug } = await import('../lib/server/portfolio-storage')
    const { GET: publicPortfolioGet } = await import('../app/p/[slug]/route')
    const withPhoto = injectPortfolioPhoto(html, 'data:image/jpeg;base64,/9j/4AAQ')
    const savedPf = await saveUserPortfolio({
      username: uname,
      fullName: 'Sara Benali',
      headline: 'Full-Stack Developer',
      html: withPhoto,
      hasPhoto: true,
    })
    const loadedPf = savedPf.ok ? await getUserPortfolioWithHtml(uname, savedPf.meta.id) : null
    const rawRes = savedPf.ok
      ? await portfolioRawGet(
          new NextRequest(`http://localhost/api/portfolio/raw?id=${savedPf.meta.id}`, {
            headers: { cookie: `${USER_COOKIE}=${userToken}` },
          })
        )
      : null
    const slug = savedPf.ok ? savedPf.meta.slug || '' : ''
    const bySlug = slug ? await getPublicPortfolioHtmlBySlug(slug) : null
    const publicRes = slug
      ? await publicPortfolioGet(new NextRequest(`http://localhost/p/${slug}`), {
          params: Promise.resolve({ slug }),
        })
      : null
    const publicHtml = publicRes ? await publicRes.text() : ''
    const deletedPf = savedPf.ok ? await deleteUserPortfolio(uname, savedPf.meta.id) : false
    const bySlugAfterDelete = slug ? await getPublicPortfolioHtmlBySlug(slug) : null
    const publicResAfterDelete = slug
      ? await publicPortfolioGet(new NextRequest(`http://localhost/p/${slug}`), {
          params: Promise.resolve({ slug }),
        })
      : null
    check(
      'portfolio: template renders natochi.cv style, injects user photo, stores & retrieves HTML, serves raw & public /p/[slug] & deletes',
      html.includes('Sara Benali') &&
        html.includes('Libre Franklin') &&
        html.includes('id="sheet"') &&
        html.includes('rel="icon"') &&
        html.includes('data:image/svg+xml') &&
        html.includes('pegada') &&
        html.includes('work with me') &&
        withPhoto.includes('data:image/jpeg;base64,/9j/4AAQ') &&
        savedPf.ok &&
        Boolean(slug) &&
        loadedPf !== null &&
        loadedPf.html === withPhoto &&
        rawRes?.status === 200 &&
        rawRes.headers.get('content-type')?.includes('text/html') === true &&
        bySlug?.html === withPhoto &&
        publicRes?.status === 200 &&
        publicRes.headers.get('content-type')?.includes('text/html') === true &&
        publicHtml === withPhoto &&
        deletedPf === true &&
        bySlugAfterDelete === null &&
        publicResAfterDelete?.status === 404,
      {
        savedOk: savedPf.ok,
        slug,
        loadedMatch: loadedPf?.html === withPhoto,
        rawStatus: rawRes?.status,
        publicStatus: publicRes?.status,
        publicAfterDeleteStatus: publicResAfterDelete?.status,
        deletedPf,
      }
    )
    void grantPortfolioCredits
  }

  // ---------------------------------------------------------------------------
  // 25. Promo code "Welcome2026" (3-day validity, 5 CV + 1 Portfolio, expires to 0)
  // ---------------------------------------------------------------------------
  {
    __resetLocalQuotaStoreForTests()
    __resetPromoForTests()
    const { createOrUpdatePromoCode } = await import('../lib/server/promo')
    const { hmacIdentifier } = await import('../lib/server/visitor')
    await createOrUpdatePromoCode({
      code: 'Welcome2026',
      credits: 1,
      cvCredits: 5,
      validDays: 3,
      active: true,
    })
    const { signUserSessionToken, USER_COOKIE } = await import('../lib/server/user-session')
    const promoUserA = 'promouser_a'
    const promoUserB = 'promouser_b'
    const tokenA = signUserSessionToken(promoUserA)
    const tokenB = signUserSessionToken(promoUserB)
    const adminJwt = await signAdminJwt()
    const identityA = {
      ipHash: hmacIdentifier('ip', '198.51.100.245'),
      deviceHash: hmacIdentifier('usr', promoUserA),
      rawDeviceId: 'promo-dev-a',
      cookieTokenToSet: null,
      accountUsername: promoUserA,
    }

    // 1) Applying "welcome2026" validates eligibility ONLY (requiresPayment=true, 0 credits granted yet)
    const redeemRes = await promoPost(
      new NextRequest('http://localhost/api/portfolio/promo', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-vercel-forwarded-for': '198.51.100.245',
          cookie: `${USER_COOKIE}=${tokenA}`,
        },
        body: JSON.stringify({ code: 'welcome2026' }),
      })
    )
    const redeemBody = (await redeemRes.json()) as {
      ok?: boolean
      valid?: boolean
      requiresPayment?: boolean
      creditsAdded?: number
      cvCreditsAdded?: number
      promoPortfolioCredits?: number
      promoCvCredits?: number
      code?: string
    }
    const creditsAfterValidate = await getPortfolioCredits(promoUserA)
    const cvAfterValidate = await getCvMonthlyQuotaStatus(identityA)

    // 2) Submitting a payment receipt with promoCode="Welcome2026" keeps request PENDING with 0 credits granted
    const promoReceipt = new File(
      [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])],
      'promo-cih.png',
      { type: 'image/png' }
    )
    const promoForm = new FormData()
    promoForm.append('kind', 'bundle')
    promoForm.append('promoCode', 'Welcome2026')
    promoForm.append('receipt', promoReceipt)
    const pendingRes = await cvCreditReqPost(
      new NextRequest('http://localhost/api/cv-credit-request', {
        method: 'POST',
        headers: { 'x-vercel-forwarded-for': '198.51.100.245', cookie: `${USER_COOKIE}=${tokenA}` },
        body: promoForm,
      })
    )
    const pendingBody = (await pendingRes.json()) as {
      ok?: boolean
      id?: string
      status?: string
      promoCode?: string | null
    }
    const creditsWhilePending = await getPortfolioCredits(promoUserA)
    const cvWhilePending = await getCvMonthlyQuotaStatus(identityA)

    // 3) Admin approves payment receipt -> NOW grants 5 CV + 1 Portfolio (expiring to 0 after 3 days)
    const approvePromoRes = await adminCvCreditReqPost(
      new NextRequest('http://localhost/api/admin/cv-credit-requests', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: `${ADMIN_COOKIE}=${adminJwt}` },
        body: JSON.stringify({ id: pendingBody.id, action: 'approve' }),
      })
    )
    const creditsA = await getPortfolioCredits(promoUserA)
    const cvDuringPromo = await getCvMonthlyQuotaStatus(identityA)
    const afterExpiry = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000)
    const creditsAfterExpiry = await getPortfolioCredits(promoUserA, afterExpiry)
    const cvAfterExpiry = await getCvMonthlyQuotaStatus(identityA, afterExpiry)

    // Repeat validation/redemption by same user returns 409
    const repeatRes = await promoPost(
      new NextRequest('http://localhost/api/portfolio/promo', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-vercel-forwarded-for': '198.51.100.245',
          cookie: `${USER_COOKIE}=${tokenA}`,
        },
        body: JSON.stringify({ code: 'Welcome2026' }),
      })
    )

    // Same device trying with another user returns 409
    const devRes = await redeemPortfolioPromoCode({
      code: 'Welcome2026',
      username: promoUserB,
      deviceHash: 'shared-device-1',
    })
    const devDupRes = await redeemPortfolioPromoCode({
      code: 'Welcome2026',
      username: 'promouser_c',
      deviceHash: 'shared-device-1',
    })

    // Expired (> 3 days after creation) returns 410
    const expiredRes = await redeemPortfolioPromoCode({
      code: 'Welcome2026',
      username: 'promouser_expired',
      deviceHash: 'unique-dev-expired',
      now: afterExpiry,
    })

    // Admin list & toggle active=false blocks user promo validation
    const adminListRes = await adminPromoGet(
      new NextRequest('http://localhost/api/admin/promo', {
        headers: { cookie: `${ADMIN_COOKIE}=${adminJwt}` },
      })
    )
    const adminListBody = (await adminListRes.json()) as { promos?: Array<{ code: string; redemptions: number }> }
    await adminPromoPatch(
      new NextRequest('http://localhost/api/admin/promo', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', cookie: `${ADMIN_COOKIE}=${adminJwt}` },
        body: JSON.stringify({ code: 'Welcome2026', active: false }),
      })
    )
    const pausedRes = await promoPost(
      new NextRequest('http://localhost/api/portfolio/promo', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-vercel-forwarded-for': '198.51.100.246',
          cookie: `${USER_COOKIE}=${tokenB}`,
        },
        body: JSON.stringify({ code: 'Welcome2026' }),
      })
    )

    check(
      'promo: Welcome2026 requires payment receipt & admin approval (pending=0), then grants 5 CV + 1 portfolio & expires to 0',
      redeemRes.status === 200 &&
        redeemBody.ok === true &&
        redeemBody.valid === true &&
        redeemBody.requiresPayment === true &&
        redeemBody.creditsAdded === 0 &&
        redeemBody.cvCreditsAdded === 0 &&
        redeemBody.promoCvCredits === 5 &&
        redeemBody.promoPortfolioCredits === 1 &&
        creditsAfterValidate === 0 &&
        cvAfterValidate.ok &&
        cvAfterValidate.status.limit === 3 &&
        pendingRes.status === 200 &&
        pendingBody.status === 'pending' &&
        pendingBody.promoCode === 'Welcome2026' &&
        creditsWhilePending === 0 &&
        cvWhilePending.ok &&
        cvWhilePending.status.limit === 3 &&
        approvePromoRes.status === 200 &&
        creditsA === 1 &&
        cvDuringPromo.ok &&
        cvDuringPromo.status.limit === 8 &&
        creditsAfterExpiry === 0 &&
        cvAfterExpiry.ok &&
        cvAfterExpiry.status.limit === 3 &&
        repeatRes.status === 409 &&
        devRes.ok === true &&
        devDupRes.ok === false &&
        devDupRes.status === 409 &&
        expiredRes.ok === false &&
        expiredRes.status === 410 &&
        adminListRes.status === 200 &&
        (adminListBody.promos?.some((p) => p.code === 'WELCOME2026' && p.redemptions >= 2) ?? false) &&
        pausedRes.status === 410,
      {
        redeemStatus: redeemRes.status,
        redeemBody,
        creditsAfterValidate,
        pendingBody,
        creditsWhilePending,
        approveStatus: approvePromoRes.status,
        cvDuringPromo,
        creditsAfterExpiry,
        cvAfterExpiry,
        repeatStatus: repeatRes.status,
        devRes,
        devDupRes,
        expiredRes,
        pausedStatus: pausedRes.status,
      }
    )
    __resetPromoForTests()
  }

  // ---------------------------------------------------------------------------
  // 26. Admin hardening (double-approve race lock, login/logout CSRF, user purge, audit log)
  // ---------------------------------------------------------------------------
  {
    const { signAdminJwt, ADMIN_COOKIE } = await import('../lib/server/auth')
    const { signUserSessionToken, USER_COOKIE } = await import('../lib/server/user-session')
    const { registerUser, deleteUserByAdmin } = await import('../lib/server/user-auth')
    const { getPortfolioCredits } = await import('../lib/server/quota')
    const { saveUserPortfolio, getPublicPortfolioHtmlBySlug } = await import('../lib/server/portfolio-storage')
    const { listAdminAuditLogs } = await import('../lib/server/admin-metrics')
    const { POST: cvCreditReqPost } = await import('../app/api/cv-credit-request/route')
    const { POST: adminLoginPost } = await import('../app/api/auth/admin-login/route')
    const { POST: adminLogoutPost } = await import('../app/api/auth/admin-logout/route')

    const adminJwt = (await signAdminJwt())!
    const csrfLoginRes = await adminLoginPost(
      new NextRequest('http://localhost/api/auth/admin-login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
        body: JSON.stringify({ email: 'a@b.c', password: 'x' }),
      })
    )
    const csrfLogoutRes = await adminLogoutPost(
      new NextRequest('http://localhost/api/auth/admin-logout', {
        method: 'POST',
        headers: { origin: 'https://evil.example' },
      })
    )

    const uname = 'auditpurgeuser'
    await registerUser(uname, 'Password123!', undefined, { bypassDeviceLimit: true })
    const userToken = signUserSessionToken(uname)
    const pngReceipt = new File(
      [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])],
      'cih-race.png',
      { type: 'image/png' }
    )
    const reqForm = new FormData()
    reqForm.append('kind', 'portfolio')
    reqForm.append('receipt', pngReceipt)
    reqForm.append('note', 'race check')
    const submitRes = await cvCreditReqPost(
      new NextRequest('http://localhost/api/cv-credit-request', {
        method: 'POST',
        headers: { 'x-vercel-forwarded-for': '198.51.100.247', cookie: `${USER_COOKIE}=${userToken}` },
        body: reqForm,
      })
    )
    const submitBody = (await submitRes.json()) as { id?: string }

    // Fire two simultaneous approve calls on the exact same pending receipt
    const [appA, appB] = await Promise.all([
      adminCvCreditReqPost(
        new NextRequest('http://localhost/api/admin/cv-credit-requests', {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie: `${ADMIN_COOKIE}=${adminJwt}` },
          body: JSON.stringify({ id: submitBody.id, action: 'approve' }),
        })
      ),
      adminCvCreditReqPost(
        new NextRequest('http://localhost/api/admin/cv-credit-requests', {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie: `${ADMIN_COOKIE}=${adminJwt}` },
          body: JSON.stringify({ id: submitBody.id, action: 'approve' }),
        })
      ),
    ])
    const statuses = [appA.status, appB.status].sort((x, y) => x - y)
    const creditsAfterRace = await getPortfolioCredits(uname)

    // Save a portfolio then delete user via admin -> verify /p/<slug> is purged
    const pfSaved = await saveUserPortfolio({
      username: uname,
      fullName: 'Audit Purge',
      headline: 'Engineer',
      html: '<html><body>hi</body></html>',
      hasPhoto: false,
    })
    const slugBefore = pfSaved.ok ? pfSaved.meta.slug || '' : ''
    const beforeDelete = slugBefore ? await getPublicPortfolioHtmlBySlug(slugBefore) : null
    const deletedRes = await deleteUserByAdmin(uname)
    const afterDelete = slugBefore ? await getPublicPortfolioHtmlBySlug(slugBefore) : null
    const auditEntries = await listAdminAuditLogs(10)

    check(
      'admin-hardening: atomic receipt lock blocks double grant, CSRF login/logout blocked, delete purges portfolios, audit logged',
      csrfLoginRes.status === 403 &&
        csrfLogoutRes.status === 403 &&
        submitRes.status === 200 &&
        statuses[0] === 200 &&
        statuses[1] === 409 &&
        creditsAfterRace === 1 &&
        beforeDelete !== null &&
        deletedRes.ok === true &&
        afterDelete === null &&
        auditEntries.some((e) => e.action === 'receipt_approved'),
      {
        csrfLogin: csrfLoginRes.status,
        csrfLogout: csrfLogoutRes.status,
        statuses,
        creditsAfterRace,
        beforeDelete: Boolean(beforeDelete),
        afterDelete,
        auditCount: auditEntries.length,
      }
    )
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) process.exit(1)
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})
