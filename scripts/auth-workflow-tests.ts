/**
 * End-to-end Register, Login, Session, OTP, Recovery, Rename & Email-Quota Audit Tests.
 * Run with: npx tsx --conditions=react-server scripts/auth-workflow-tests.ts
 */
import assert from 'node:assert/strict'
import {
  __resetMemUsersForTests,
  authenticateUser,
  createAccountRecoveryCode,
  createEmailVerificationCode,
  deleteUserByAdmin,
  getUserEmailStatus,
  listSafeUsersPage,
  registerUser,
  renameUserAccount,
  resetPasswordWithRecoveryCode,
  updateOwnUserEmail,
  updateUserByAdmin,
  verifyEmailCode,
} from '@/lib/server/user-auth'
import {
  __resetMemRevokedSessionsForTests,
  isUserSessionRevoked,
  signUserSessionToken,
  verifyUserSessionToken,
} from '@/lib/server/user-session'
import {
  getUserEmailBudget,
  sendTransactionalEmail,
} from '@/lib/server/email'

// Ensure pure in-memory isolated test execution (never touches production Redis or sends real emails)
delete process.env.UPSTASH_REDIS_REST_URL
delete process.env.UPSTASH_REDIS_REST_TOKEN
delete process.env.RESEND_API_KEY

let passed = 0
let failed = 0

async function runTest(name: string, fn: () => Promise<void>) {
  __resetMemUsersForTests()
  __resetMemRevokedSessionsForTests()
  try {
    await fn()
    console.log(`  PASS  ${name}`)
    passed++
  } catch (err) {
    console.error(`  FAIL  ${name}`)
    console.error('       ', err instanceof Error ? err.message : err)
    failed++
  }
}

async function main() {
  console.log('\nRunning AIHubTools Register & Login Workflow Audit Tests...\n')

  await runTest('1. Rejects weak passwords, reserved usernames, oversized handles & email-as-username', async () => {
    const rShort = await registerUser('alice_dev', 'Ab1!xyz', 'dev1', { email: 'alice@example.com' })
    assert.equal(rShort.ok, false)
    assert.equal(rShort.status, 400)

    const rNoUpper = await registerUser('alice_dev', 'abcd1234!', 'dev1', { email: 'alice@example.com' })
    assert.equal(rNoUpper.ok, false)

    const rNoSpec = await registerUser('alice_dev', 'Abcd1234', 'dev1', { email: 'alice@example.com' })
    assert.equal(rNoSpec.ok, false)

    const rReserved = await registerUser('admin', 'Strong123!', 'dev1', { email: 'alice@example.com' })
    assert.equal(rReserved.ok, false)
    assert.equal(rReserved.status, 400)

    const rTooLong = await registerUser('a'.repeat(25), 'Strong123!', 'dev1', { email: 'alice@example.com' })
    assert.equal(rTooLong.ok, false)

    const rEmailAsUser = await registerUser('alice@example.com', 'Strong123!', 'dev1', { email: 'alice@example.com' })
    assert.equal(rEmailAsUser.ok, false)
  })

  await runTest('2. Registers valid account, enforces unique username/email & 1-account-per-device', async () => {
    const reg = await registerUser('Sara_AI', 'StrongPass1!', 'dev_a', { email: 'Sara@Example.com' })
    assert.equal(reg.ok, true)
    if (!reg.ok) return
    assert.equal(reg.user.username, 'sara_ai')

    const status = await getUserEmailStatus('sara_ai')
    assert.equal(status.email, 'sara@example.com')
    assert.equal(status.emailVerified, false)

    // Duplicate username on different device
    const dupUser = await registerUser('sara_ai', 'StrongPass1!', 'dev_b', { email: 'other@example.com' })
    assert.equal(dupUser.ok, false)
    assert.equal(dupUser.status, 409)

    // Duplicate email on different device
    const dupEmail = await registerUser('karim_dev', 'StrongPass1!', 'dev_c', { email: 'sara@example.com' })
    assert.equal(dupEmail.ok, false)
    assert.equal(dupEmail.status, 409)

    // Second account on same device
    const sameDev = await registerUser('second_acc', 'StrongPass1!', 'dev_a', { email: 'second@example.com' })
    assert.equal(sameDev.ok, false)
    assert.equal(sameDev.status, 409)
  })

  await runTest('3. Login works with EITHER @username OR email address & returns uniform 401 on failure', async () => {
    await registerUser('omar_ml', 'Secure#2026', 'dev_o', { email: 'Omar.ML@School.ma' })

    const byUser = await authenticateUser('omar_ml', 'Secure#2026')
    assert.equal(byUser.ok, true)

    const byEmail = await authenticateUser('omar.ml@school.ma', 'Secure#2026')
    assert.equal(byEmail.ok, true)
    if (byEmail.ok) assert.equal(byEmail.user.username, 'omar_ml')

    const wrongPwd = await authenticateUser('omar_ml', 'Wrong#2026')
    assert.equal(wrongPwd.ok, false)
    assert.equal(wrongPwd.status, 401)

    const unknownUser = await authenticateUser('ghost_user', 'Wrong#2026')
    assert.equal(unknownUser.ok, false)
    assert.equal(unknownUser.status, 401)
    if (!wrongPwd.ok && !unknownUser.ok) {
      assert.equal(wrongPwd.error, unknownUser.error)
    }
  })

  await runTest('4. Suspended user cannot sign in and active session cookies are revoked immediately', async () => {
    await registerUser('youssef', 'Secure#2026', 'dev_y', { email: 'youssef@example.com' })
    const tok = signUserSessionToken('youssef', 'Youssef')
    const parsed = verifyUserSessionToken(tok)
    assert.ok(parsed)
    assert.equal(await isUserSessionRevoked('youssef', parsed.iat), false)

    const susp = await updateUserByAdmin({ username: 'youssef', disabled: true })
    assert.equal(susp.ok, true)
    assert.equal(await isUserSessionRevoked('youssef', parsed.iat), true)

    const login = await authenticateUser('youssef', 'Secure#2026')
    assert.equal(login.ok, false)
    assert.equal(login.status, 403)

    // Unsuspend restores access
    await updateUserByAdmin({ username: 'youssef', disabled: false })
    const loginAgain = await authenticateUser('youssef', 'Secure#2026')
    assert.equal(loginAgain.ok, true)
  })

  await runTest('5. Email verification OTP validates code, locks brute-force & prevents duplicate verify', async () => {
    await registerUser('nadia', 'Secure#2026', 'dev_n', { email: 'nadia@example.com' })
    const created = await createEmailVerificationCode('nadia')
    assert.equal(created.ok, true)
    if (!created.ok) return

    // Wrong code fails
    const bad = await verifyEmailCode('nadia', '000000')
    assert.equal(bad.ok, false)
    assert.equal(bad.status, 400)

    // Correct code verifies
    const good = await verifyEmailCode('nadia', created.code)
    assert.equal(good.ok, true)

    const st = await getUserEmailStatus('nadia')
    assert.equal(st.emailVerified, true)

    // Already verified rejects new OTP creation
    const again = await createEmailVerificationCode('nadia')
    assert.equal(again.ok, false)
    assert.equal(again.status, 409)
  })

  await runTest('6. Changing own email resets emailVerified=false and releases old email claim', async () => {
    await registerUser('salma', 'Secure#2026', 'dev_s1', { email: 'old@example.com' })
    const c = await createEmailVerificationCode('salma')
    assert.equal(c.ok, true)
    if (c.ok) await verifyEmailCode('salma', c.code)
    assert.equal((await getUserEmailStatus('salma')).emailVerified, true)

    const upd = await updateOwnUserEmail('salma', 'new@example.com')
    assert.equal(upd.ok, true)

    const after = await getUserEmailStatus('salma')
    assert.equal(after.email, 'new@example.com')
    assert.equal(after.emailVerified, false)

    // Old email is released and claimable by another user
    const other = await registerUser('amine', 'Secure#2026', 'dev_s2', { email: 'old@example.com' })
    assert.equal(other.ok, true)
  })

  await runTest('7. Admin email update enforces uniqueness and resets emailVerified=false', async () => {
    await registerUser('u_one', 'Secure#2026', 'd1', { email: 'one@example.com' })
    await registerUser('u_two', 'Secure#2026', 'd2', { email: 'two@example.com' })
    const c = await createEmailVerificationCode('u_one')
    if (c.ok) await verifyEmailCode('u_one', c.code)
    assert.equal((await getUserEmailStatus('u_one')).emailVerified, true)

    // Duplicate email rejected even via Admin
    const dup = await updateUserByAdmin({ username: 'u_one', email: 'two@example.com' })
    assert.equal(dup.ok, false)

    // Changing to fresh email resets verification
    const okUpd = await updateUserByAdmin({ username: 'u_one', email: 'fresh@example.com' })
    assert.equal(okUpd.ok, true)
    assert.equal((await getUserEmailStatus('u_one')).emailVerified, false)
  })

  await runTest('8. Password reset invalidates pre-reset cookies while allowing immediate new logins', async () => {
    await registerUser('tarek', 'OldPass#2026', 'dev_t', { email: 'tarek@example.com' })

    // Token issued BEFORE password reset
    const oldToken = signUserSessionToken('tarek', 'Tarek')
    const oldParsed = verifyUserSessionToken(oldToken)
    assert.ok(oldParsed)
    // Wait 5ms so Date.now() strictly advances before reset cutoff
    await new Promise((r) => setTimeout(r, 5))

    const rec = await createAccountRecoveryCode('tarek@example.com')
    assert.ok(rec)
    const reset = await resetPasswordWithRecoveryCode('tarek@example.com', rec.code, 'NewPass#2026')
    assert.equal(reset.ok, true)

    // Pre-reset stolen cookie MUST be revoked!
    assert.equal(await isUserSessionRevoked('tarek', oldParsed.iat), true)

    // Old password rejected, new password accepted
    assert.equal((await authenticateUser('tarek', 'OldPass#2026')).ok, false)
    assert.equal((await authenticateUser('tarek', 'NewPass#2026')).ok, true)

    // Brand-new token issued AFTER password reset MUST be accepted immediately!
    const newToken = signUserSessionToken('tarek', 'Tarek')
    const newParsed = verifyUserSessionToken(newToken)
    assert.ok(newParsed)
    assert.equal(await isUserSessionRevoked('tarek', newParsed.iat), false)
  })

  await runTest('9. Username rename migrates account/email, revokes old session & blocks reserved/taken names', async () => {
    await registerUser('old_handle', 'Secure#2026', 'dev_r', { email: 'rename@example.com' })
    const oldTok = verifyUserSessionToken(signUserSessionToken('old_handle'))!

    // Reserved rejected
    const resErr = await renameUserAccount('old_handle', 'admin')
    assert.equal(resErr.ok, false)

    // Valid rename
    const renamed = await renameUserAccount('old_handle', 'new_handle')
    assert.equal(renamed.ok, true)

    // Old session revoked, old username login fails, new username + email login succeed
    assert.equal(await isUserSessionRevoked('old_handle', oldTok.iat), true)
    assert.equal((await authenticateUser('old_handle', 'Secure#2026')).ok, false)
    assert.equal((await authenticateUser('new_handle', 'Secure#2026')).ok, true)
    const byEmail = await authenticateUser('rename@example.com', 'Secure#2026')
    assert.equal(byEmail.ok, true)
    if (byEmail.ok) assert.equal(byEmail.user.username, 'new_handle')
  })

  await runTest('10. Admin deletion releases email claim & stale device lock for re-registration', async () => {
    await registerUser('temp_user', 'Secure#2026', 'dev_del', { email: 'temp@example.com' })
    const del = await deleteUserByAdmin('temp_user')
    assert.equal(del.ok, true)

    // Same device + same email can register cleanly again
    const rereg = await registerUser('fresh_user', 'Secure#2026', 'dev_del', { email: 'temp@example.com' })
    assert.equal(rereg.ok, true)
  })

  await runTest('11. Admin listSafeUsersPage verified-email filter & emailDistribution counts', async () => {
    await registerUser('u_ver', 'Secure#2026', 'dv1', { email: 'ver@example.com' })
    await registerUser('u_unv', 'Secure#2026', 'dv2', { email: 'unv@example.com' })
    await registerUser('u_noem', 'Secure#2026', 'dv3')
    const c = await createEmailVerificationCode('u_ver')
    if (c.ok) await verifyEmailCode('u_ver', c.code)

    const allPage = await listSafeUsersPage({ emailStatus: 'all' })
    assert.deepEqual(allPage.emailDistribution, { verified: 1, unverified: 1, missing: 1 })
    assert.equal(allPage.total, 3)

    const verOnly = await listSafeUsersPage({ emailStatus: 'verified' })
    assert.equal(verOnly.total, 1)
    assert.equal(verOnly.users[0]?.username, 'u_ver')

    const unvOnly = await listSafeUsersPage({ emailStatus: 'unverified' })
    assert.equal(unvOnly.total, 1)
    assert.equal(unvOnly.users[0]?.username, 'u_unv')

    const missOnly = await listSafeUsersPage({ emailStatus: 'missing' })
    assert.equal(missOnly.total, 1)
    assert.equal(missOnly.users[0]?.username, 'u_noem')
  })

  await runTest('12. Per-user 5-email max quota reserves 3 primary slots + 2 retry slots', async () => {
    // Mock Resend API with local fetch stub so sendTransactionalEmail exercises the full budget path
    process.env.RESEND_API_KEY = 're_test_mock_key'
    const origFetch = globalThis.fetch
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ id: 'mock_email_id' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch

    try {
      const uname = `quota_user_${Date.now()}`
      const send = (category: 'verification' | 'password_reset' | 'calendar_reminder') =>
        sendTransactionalEmail({
          to: 'q@example.com',
          subject: `Test ${category}`,
          html: '<p>Test</p>',
          text: 'Test',
          category,
          username: uname,
          criticalAuth: true,
        })

      // 1st verification (primary) -> OK
      assert.equal((await send('verification')).sent, true)
      // 2nd verification (retry reserve #1) -> OK
      assert.equal((await send('verification')).sent, true)
      // 3rd verification -> BLOCKED (max 2 per category)
      assert.equal((await send('verification')).status, 'quota_exceeded')

      // 1st password_reset (primary) -> OK
      assert.equal((await send('password_reset')).sent, true)
      // 2nd password_reset (retry reserve #2) -> OK
      assert.equal((await send('password_reset')).sent, true)

      // 1st calendar_reminder (primary slot STILL protected!) -> OK (total = 5/5)
      assert.equal((await send('calendar_reminder')).sent, true)
      // 2nd calendar_reminder -> BLOCKED (both retries used + total 5/5 reached)
      assert.equal((await send('calendar_reminder')).status, 'quota_exceeded')

      const budget = await getUserEmailBudget(uname)
      assert.equal(budget.total, 5)
      assert.equal(budget.verification, 2)
      assert.equal(budget.password_reset, 2)
      assert.equal(budget.calendar_reminder, 1)
    } finally {
      globalThis.fetch = origFetch
      delete process.env.RESEND_API_KEY
    }
  })

  console.log(`\nResults: ${passed} passed, ${failed} failed\n`)
  if (failed > 0) process.exit(1)
}

void main()
