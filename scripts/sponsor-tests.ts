/**
 * B2B Sponsorship, Media Kit Inquiry, Click Redirect & Admin Manager Tests
 * Run: npx tsx --conditions=react-server scripts/sponsor-tests.ts
 */

import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { ADMIN_COOKIE, signAdminJwt } from '../lib/server/auth'
import { __resetLocalQuotaStoreForTests } from '../lib/server/quota'
import { __resetSponsorsForTests, listAdminSponsorData } from '../lib/server/sponsors'
import { POST as inquiryPost } from '../app/api/sponsor/inquiry/route'
import { GET as activeGet } from '../app/api/sponsor/active/route'
import { GET as clickGet } from '../app/api/sponsor/click/route'
import {
  DELETE as adminSponsorDelete,
  GET as adminSponsorGet,
  PATCH as adminSponsorPatch,
  POST as adminSponsorPost,
} from '../app/api/admin/sponsors/route'

async function run() {
  process.env.AUTH_SECRET = 'test-auth-secret-sponsors-suite-minimum-32-chars'
  __resetSponsorsForTests()
  __resetLocalQuotaStoreForTests()

  let passed = 0
  const ok = (name: string) => {
    passed++
    console.log(`ok    ${name}`)
  }

  // 1. CSRF cross-site blocked on POST /api/sponsor/inquiry
  const csrfRes = await inquiryPost(
    new NextRequest('http://localhost/api/sponsor/inquiry', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'sec-fetch-site': 'cross-site',
        'x-vercel-forwarded-for': '198.51.100.10',
      },
      body: JSON.stringify({
        name: 'Attacker',
        email: 'bad@example.com',
        productUrl: 'https://example.com',
      }),
    })
  )
  assert.equal(csrfRes.status, 403, 'cross-site inquiry must be 403')
  ok('inquiry: blocks cross-site CSRF POST with 403')

  // 2. Rejects invalid URL (e.g. javascript:) and missing fields with 400
  const badUrlRes = await inquiryPost(
    new NextRequest('http://localhost/api/sponsor/inquiry', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-vercel-forwarded-for': '198.51.100.11',
      },
      body: JSON.stringify({
        name: 'Bad URL Co',
        email: 'team@badurl.example',
        productUrl: 'javascript:alert(1)',
        packageId: 'launch_bundle',
      }),
    })
  )
  assert.equal(badUrlRes.status, 400, 'javascript: productUrl must return 400')
  ok('inquiry: rejects invalid / javascript: productUrl with 400')

  // 3. Honeypot silently succeeds (200) without storing inquiry
  const hpRes = await inquiryPost(
    new NextRequest('http://localhost/api/sponsor/inquiry', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-vercel-forwarded-for': '198.51.100.12',
      },
      body: JSON.stringify({
        name: 'Spam Bot',
        email: 'bot@spam.example',
        productUrl: 'https://spam.example',
        companyFax: '555-SPAM',
      }),
    })
  )
  assert.equal(hpRes.status, 200)
  const afterHp = await listAdminSponsorData()
  assert.equal(afterHp.inquiries.length, 0, 'honeypot must not persist spam inquiry')
  ok('inquiry: honeypot returns silent 200 without persisting')

  // 4. Valid inquiry persists + 6th inquiry within 1h from same IP rate-limited (429)
  const validIp = '198.51.100.13'
  for (let i = 0; i < 5; i++) {
    const res = await inquiryPost(
      new NextRequest('http://localhost/api/sponsor/inquiry', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-vercel-forwarded-for': validIp,
        },
        body: JSON.stringify({
          name: `Partner Brand ${i}`,
          email: `growth${i}@partner.example`,
          productUrl: 'https://partner.example',
          packageId: 'featured_pin',
          notes: 'March launch week',
        }),
      })
    )
    assert.equal(res.status, 200)
  }
  const rlRes = await inquiryPost(
    new NextRequest('http://localhost/api/sponsor/inquiry', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-vercel-forwarded-for': validIp,
      },
      body: JSON.stringify({
        name: 'Sixth Inquiry',
        email: 'sixth@partner.example',
        productUrl: 'https://partner.example',
      }),
    })
  )
  assert.equal(rlRes.status, 429, '6th inquiry within 1h must return 429')
  const storedAfterInq = await listAdminSponsorData()
  assert.equal(storedAfterInq.inquiries.length, 5)
  const inquiryId = storedAfterInq.inquiries[0]!.id
  ok('inquiry: valid submissions stored cleanly & 6th IP request rate-limited (429)')

  // 5. Admin /api/admin/sponsors requires auth (401)
  const unauthAdmin = await adminSponsorGet(new NextRequest('http://localhost/api/admin/sponsors'))
  assert.equal(unauthAdmin.status, 401)
  ok('admin-sponsors: unauthenticated GET returns 401')

  const adminJwt = await signAdminJwt()
  const adminCookie = `${ADMIN_COOKIE}=${adminJwt}`

  // 6. Admin rejects javascript: targetUrl
  const badSlotRes = await adminSponsorPost(
    new NextRequest('http://localhost/api/admin/sponsors', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({
        brandName: 'XSS Co',
        tagline: 'Should never be allowed to redirect to javascript:',
        targetUrl: 'javascript:alert(1)',
        placement: 'tools',
      }),
    })
  )
  assert.equal(badSlotRes.status, 400)
  ok('admin-sponsors: rejects javascript: targetUrl with 400')

  // 7. Create live active slot & paused slot -> active endpoint filters cleanly
  const createLive = await adminSponsorPost(
    new NextRequest('http://localhost/api/admin/sponsors', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({
        brandName: 'DevStack Cloud',
        tagline: 'Deploy AI inference APIs globally in 30 seconds with free hobby credits.',
        logoUrl: '/logos/vercel.svg',
        targetUrl: 'https://devstack.example/ai',
        ctaLabel: 'Start Free',
        promoCode: 'AIHUB20',
        placement: 'tools',
        active: true,
        validDays: 30,
      }),
    })
  )
  assert.equal(createLive.status, 200)
  const liveSlotBody = (await createLive.json()) as { slot: { id: string } }
  const liveSlotId = liveSlotBody.slot.id

  const createPaused = await adminSponsorPost(
    new NextRequest('http://localhost/api/admin/sponsors', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({
        brandName: 'Paused Brand',
        tagline: 'Should stay hidden while paused by admin.',
        targetUrl: 'https://paused.example',
        placement: 'homepage',
        active: false,
      }),
    })
  )
  assert.equal(createPaused.status, 200)

  const activeRes = await activeGet()
  assert.equal(activeRes.status, 200)
  const activeBody = (await activeRes.json()) as { slots: Array<{ id: string; brandName: string }> }
  assert.equal(activeBody.slots.length, 1)
  assert.equal(activeBody.slots[0]!.id, liveSlotId)
  ok('public-active: returns only active non-expired slots (excludes paused)')

  // 8. Click redirect appends UTM params, increments clicks, and returns 404 for unknown/paused ID
  const clickRes = await clickGet(
    new NextRequest(`http://localhost/api/sponsor/click?id=${encodeURIComponent(liveSlotId)}`)
  )
  assert.equal(clickRes.status, 302)
  const loc = clickRes.headers.get('location') ?? ''
  assert.ok(loc.startsWith('https://devstack.example/ai?'), `unexpected redirect location: ${loc}`)
  assert.ok(loc.includes('utm_source=aihubtools'))
  assert.ok(loc.includes('utm_campaign=tools'))

  const afterClickData = await listAdminSponsorData()
  const trackedSlot = afterClickData.slots.find((s) => s.id === liveSlotId)
  assert.equal(trackedSlot?.clicks, 1, 'click counter must increment atomically')

  const missingClick = await clickGet(new NextRequest('http://localhost/api/sponsor/click?id=missing'))
  assert.equal(missingClick.status, 404)
  ok('click-redirect: increments click counter & 302 redirects with UTM (404 on unknown)')

  // 9. Admin PATCH toggles slot active & updates inquiry status, DELETE cleans up
  const patchSlot = await adminSponsorPatch(
    new NextRequest('http://localhost/api/admin/sponsors', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ kind: 'slot', id: liveSlotId, active: false }),
    })
  )
  assert.equal(patchSlot.status, 200)

  const patchInq = await adminSponsorPatch(
    new NextRequest('http://localhost/api/admin/sponsors', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ kind: 'inquiry', id: inquiryId, status: 'replied' }),
    })
  )
  assert.equal(patchInq.status, 200)

  const pausedClick = await clickGet(
    new NextRequest(`http://localhost/api/sponsor/click?id=${encodeURIComponent(liveSlotId)}`)
  )
  assert.equal(pausedClick.status, 404, 'paused slot must not redirect')

  const delRes = await adminSponsorDelete(
    new NextRequest('http://localhost/api/admin/sponsors', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ kind: 'inquiry', id: inquiryId }),
    })
  )
  assert.equal(delRes.status, 200)
  ok('admin-sponsors: toggle active, update inquiry status & delete work cleanly')

  console.log(`\n${passed} passed, 0 failed`)
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})
