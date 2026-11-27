import 'server-only'
import { randomBytes, randomInt, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import {
  indexUserAccount,
  recordAdminMetric,
  USERS_INDEX_KEY,
} from '@/lib/server/admin-metrics'
import {
  cvBonusQuotaKey,
  cvCreditPurchaseKey,
  cvPromoBonusQuotaKey,
  getPortfolioCredits,
  portfolioCreditKey,
  portfolioPurchaseKey,
  promoPortfolioCreditKey,
  utcMonthKey,
} from '@/lib/server/quota'
import { deleteUserChatHistory, migrateUserChatHistory } from '@/lib/server/chat-sync'
import { migrateUserMentoringIdentity, purgeUserMentoringData } from '@/lib/server/mentoring/store'
import { deleteAllUserPortfolios } from '@/lib/server/portfolio-storage'
import {
  revokeUserSessions,
  revokeUserSessionsBeforeNow,
  unrevokeUserSessions,
} from '@/lib/server/user-session'
import { hmacIdentifier } from '@/lib/server/visitor'
import {
  isFailClosedMode,
  isRedisConfigured,
  redisCommandResult,
  redisPipeline,
  SIGNUP_COUNT_KEY,
} from '@/lib/server/redis'

const scryptAsync = promisify(scryptCallback) as (
  password: string,
  salt: string,
  keylen: number,
  options: { N: number; r: number; p: number }
) => Promise<Buffer>
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 } as const
const MIN_SIGNUP_PASSWORD_LENGTH = 8
const MIN_LEGACY_LOGIN_PASSWORD_LENGTH = 6
const MAX_SIGNUP_USERNAME_LENGTH = 24

const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'root',
  'support',
  'help',
  'api',
  'login',
  'logout',
  'register',
  'signup',
  'profile',
  'settings',
  'mentoring',
  'my-mentoring',
  'my_mentoring',
  'chat',
  'tools',
  'courses',
  'offers',
  'submit',
  'search',
  'guides',
  'aihubtools',
  'system',
])

export function isReservedUsername(username: string): boolean {
  return RESERVED_USERNAMES.has(normalizeUsername(username))
}

const USER_KEY_PREFIX = 'aihunt:user:'
const EMAIL_INDEX_PREFIX = 'aihunt:email:'
const DEVICE_ACCOUNT_PREFIX = 'aihunt:device:acct:'
const ADMIN_RECOVERY_USERNAME = 'yahianaim'
const ADMIN_RECOVERY_DISPLAY_NAME = 'Yahia Naim'
const ADMIN_RECOVERY_USED_KEY = `${USER_KEY_PREFIX}${ADMIN_RECOVERY_USERNAME}:recovery_used`

type StoredUser = {
  username: string
  displayName: string
  email?: string
  emailVerified?: boolean
  emailVerifiedAt?: string
  salt: string
  passwordHash: string
  createdAt: string
  disabled?: boolean
}

const memUsers = new Map<string, StoredUser>()
const memEmails = new Map<string, string>()
const memDeviceAccounts = new Map<string, string>()
let memAdminRecoveryUsed = false

const DUPLICATE_EMAIL_ERROR = 'This email address is already linked to another account.'

async function claimUniqueEmail(
  rawEmail: string,
  username: string
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const email = normalizeEmail(rawEmail)
  if (!isValidEmail(email)) {
    return { ok: false, status: 400, error: 'Please enter a valid email address.' }
  }
  if (!isRedisConfigured()) {
    const owner = memEmails.get(email)
    if (owner && owner !== username) {
      return { ok: false, status: 409, error: DUPLICATE_EMAIL_ERROR }
    }
    for (const [uname, u] of memUsers) {
      if (uname !== username && resolveStoredUserEmail(u) === email) {
        memEmails.set(email, uname)
        return { ok: false, status: 409, error: DUPLICATE_EMAIL_ERROR }
      }
    }
    memEmails.set(email, username)
    return { ok: true }
  }
  const emailKey = `${EMAIL_INDEX_PREFIX}${email}`
  const claim = await redisCommandResult<string>(['SET', emailKey, username, 'NX'])
  if (!claim.ok) {
    return { ok: false, status: 503, error: 'Authentication service temporarily unavailable.' }
  }
  if (claim.result === 'OK') return { ok: true }
  const current = await redisCommandResult<string>(['GET', emailKey])
  if (!current.ok) {
    return { ok: false, status: 503, error: 'Authentication service temporarily unavailable.' }
  }
  if (current.result === username) return { ok: true }
  return { ok: false, status: 409, error: DUPLICATE_EMAIL_ERROR }
}

async function releaseEmailClaim(rawEmail: string | undefined, username: string): Promise<void> {
  if (!rawEmail) return
  const email = normalizeEmail(rawEmail)
  if (!email) return
  if (!isRedisConfigured()) {
    if (memEmails.get(email) === username) memEmails.delete(email)
    return
  }
  const emailKey = `${EMAIL_INDEX_PREFIX}${email}`
  const current = await redisCommandResult<string>(['GET', emailKey])
  if (current.ok && current.result === username) {
    await redisCommandResult(['DEL', emailKey]).catch(() => {})
  }
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9_]/g, '')
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase().slice(0, 120)
}

export function isValidEmail(raw: string): boolean {
  const e = normalizeEmail(raw)
  return e.length >= 5 && e.length <= 120 && EMAIL_RE.test(e)
}

function resolveStoredUserEmail(
  user: { email?: string; displayName?: string } | null | undefined
): string | undefined {
  if (!user) return undefined
  if (typeof user.email === 'string' && isValidEmail(user.email)) {
    return normalizeEmail(user.email)
  }
  if (typeof user.displayName === 'string' && isValidEmail(user.displayName)) {
    return normalizeEmail(user.displayName)
  }
  return undefined
}

export function validateStrongPassword(
  password: string
): { ok: true } | { ok: false; error: string } {
  if (typeof password !== 'string' || password.length < MIN_SIGNUP_PASSWORD_LENGTH || password.length > 128) {
    return { ok: false, error: `Password must be ${MIN_SIGNUP_PASSWORD_LENGTH}–128 characters.` }
  }
  if (!/[A-Z]/.test(password)) {
    return { ok: false, error: 'Password must include at least one uppercase letter (A–Z).' }
  }
  if (!/[a-z]/.test(password)) {
    return { ok: false, error: 'Password must include at least one lowercase letter (a–z).' }
  }
  if (!/[0-9]/.test(password)) {
    return { ok: false, error: 'Password must include at least one number (0–9).' }
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return { ok: false, error: 'Password must include at least one special character (e.g. !@#$%).' }
  }
  return { ok: true }
}

export function validateCredentials(
  rawUsername: string,
  password: string,
  minPasswordLength = MIN_SIGNUP_PASSWORD_LENGTH
): { ok: true; username: string; displayName: string } | { ok: false; error: string } {
  const username = normalizeUsername(rawUsername)
  if (username.length < 2 || username.length > 32) {
    return {
      ok: false,
      error: 'Username must be 2–32 characters (letters, numbers, or underscores).',
    }
  }
  if (typeof password !== 'string' || password.length < minPasswordLength || password.length > 128) {
    return { ok: false, error: `Password must be ${minPasswordLength}–128 characters.` }
  }
  const displayName = rawUsername.trim().slice(0, 40) || username
  return { ok: true, username, displayName }
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const derived = await scryptAsync(password, salt, 64, SCRYPT_OPTIONS)
  return derived.toString('hex')
}

async function verifyPassword(password: string, salt: string, expectedHex: string): Promise<boolean> {
  const actualHex = await hashPassword(password, salt)
  const actual = Buffer.from(actualHex, 'hex')
  const expected = Buffer.from(expectedHex, 'hex')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

export type AuthUserResult =
  | { ok: true; user: { username: string; displayName: string } }
  | { ok: false; status: number; error: string; code?: string }

export async function registerUser(
  rawUsername: string,
  password: string,
  deviceHash?: string,
  options?: { bypassDeviceLimit?: boolean; email?: string }
): Promise<AuthUserResult> {
  if (typeof options?.email === 'string' && options.email.trim() && rawUsername.includes('@')) {
    return {
      ok: false,
      status: 400,
      error: 'Enter a username (not an email address) for your @profile handle.',
    }
  }
  const v = validateCredentials(rawUsername, password, MIN_SIGNUP_PASSWORD_LENGTH)
  if (!v.ok) return { ok: false, status: 400, error: v.error }
  if (v.username.length > MAX_SIGNUP_USERNAME_LENGTH) {
    return {
      ok: false,
      status: 400,
      error: `Username must be 2–${MAX_SIGNUP_USERNAME_LENGTH} characters (letters, numbers, or underscores).`,
    }
  }
  if (isReservedUsername(v.username)) {
    return { ok: false, status: 400, error: 'This username is reserved. Please pick another one.' }
  }
  const strong = validateStrongPassword(password)
  if (!strong.ok) return { ok: false, status: 400, error: strong.error }

  let initialEmail: string | undefined
  if (typeof options?.email === 'string' && options.email.trim()) {
    if (!isValidEmail(options.email)) {
      return { ok: false, status: 400, error: 'Please enter a valid email address.' }
    }
    initialEmail = normalizeEmail(options.email)
  } else if (isValidEmail(rawUsername)) {
    initialEmail = normalizeEmail(rawUsername)
  }

  const salt = randomBytes(16).toString('hex')
  const record: StoredUser = {
    username: v.username,
    displayName: v.displayName,
    ...(initialEmail ? { email: initialEmail } : {}),
    salt,
    passwordHash: await hashPassword(password, salt),
    createdAt: new Date().toISOString(),
  }

  if (!isRedisConfigured()) {
    if (isFailClosedMode()) {
      return {
        ok: false,
        status: 503,
        error: 'Authentication service temporarily unavailable.',
      }
    }
    if (deviceHash && !options?.bypassDeviceLimit) {
      const boundUsername = memDeviceAccounts.get(deviceHash)
      if (boundUsername && memUsers.has(boundUsername)) {
        return {
          ok: false,
          status: 409,
          error: 'Only one account can be created per device. Please sign in to your existing account.',
        }
      }
      if (boundUsername && !memUsers.has(boundUsername)) {
        memDeviceAccounts.delete(deviceHash)
      }
    }
    if (memUsers.has(v.username)) {
      return {
        ok: false,
        status: 409,
        error: 'Username already exists. Please sign in instead.',
      }
    }
    if (initialEmail) {
      const emailClaim = await claimUniqueEmail(initialEmail, v.username)
      if (!emailClaim.ok) return emailClaim
    }
    memUsers.set(v.username, record)
    if (deviceHash && !options?.bypassDeviceLimit) memDeviceAccounts.set(deviceHash, v.username)
    await unrevokeUserSessions(record.username)
    void recordAdminMetric('signups')
    return { ok: true, user: { username: record.username, displayName: record.displayName } }
  }

  if (deviceHash && !options?.bypassDeviceLimit) {
    const existingDevice = await redisCommandResult<string>([
      'get',
      `${DEVICE_ACCOUNT_PREFIX}${deviceHash}`,
    ])
    if (!existingDevice.ok) {
      return { ok: false, status: 503, error: 'Authentication service temporarily unavailable.' }
    }
    if (existingDevice.result) {
      // Verify the bound account still exists (if an admin deleted it, release the stale device lock)
      const boundUser = await redisCommandResult<string>([
        'get',
        `${USER_KEY_PREFIX}${existingDevice.result}`,
      ])
      if (boundUser.ok && boundUser.result) {
        return {
          ok: false,
          status: 409,
          error: 'Only one account can be created per device. Please sign in to your existing account.',
        }
      }
      if (boundUser.ok && !boundUser.result) {
        await redisCommandResult(['del', `${DEVICE_ACCOUNT_PREFIX}${deviceHash}`]).catch(() => {})
      }
    }
  }

  if (initialEmail) {
    const emailClaim = await claimUniqueEmail(initialEmail, v.username)
    if (!emailClaim.ok) return emailClaim
  }

  const res = await redisCommandResult<string>([
    'set',
    `${USER_KEY_PREFIX}${v.username}`,
    JSON.stringify(record),
    'NX',
  ])
  if (!res.ok) {
    if (initialEmail) await releaseEmailClaim(initialEmail, v.username)
    return { ok: false, status: 503, error: 'Authentication service temporarily unavailable.' }
  }
  if (res.result !== 'OK') {
    if (initialEmail) await releaseEmailClaim(initialEmail, v.username)
    return {
      ok: false,
      status: 409,
      error: 'Username already exists. Please sign in instead.',
    }
  }

  if (deviceHash && !options?.bypassDeviceLimit) {
    const claim = await redisCommandResult<string>([
      'set',
      `${DEVICE_ACCOUNT_PREFIX}${deviceHash}`,
      v.username,
      'NX',
    ])
    if (!claim.ok || claim.result !== 'OK') {
      await redisCommandResult(['del', `${USER_KEY_PREFIX}${v.username}`]).catch(() => {})
      if (initialEmail) await releaseEmailClaim(initialEmail, v.username)
      if (!claim.ok) {
        return { ok: false, status: 503, error: 'Authentication service temporarily unavailable.' }
      }
      return {
        ok: false,
        status: 409,
        error: 'Only one account can be created per device. Please sign in to your existing account.',
      }
    }
  }

  // Keep the admin signup counter accurate for every real new account
  // regardless of whether signup happened via AuthModal or /chat.
  await unrevokeUserSessions(record.username)
  await redisCommandResult(['incr', SIGNUP_COUNT_KEY]).catch(() => {})
  void recordAdminMetric('signups')
  void indexUserAccount(record.username, Date.parse(record.createdAt) || Date.now())
  return { ok: true, user: { username: record.username, displayName: record.displayName } }
}

export async function authenticateUser(
  rawIdentifier: string,
  password: string
): Promise<AuthUserResult> {
  const trimmed = rawIdentifier.trim()
  if (
    typeof password !== 'string' ||
    password.length < MIN_LEGACY_LOGIN_PASSWORD_LENGTH ||
    password.length > 128
  ) {
    return {
      ok: false,
      status: 400,
      error: `Password must be ${MIN_LEGACY_LOGIN_PASSWORD_LENGTH}–128 characters.`,
    }
  }

  if (!isRedisConfigured() && isFailClosedMode()) {
    return {
      ok: false,
      status: 503,
      error: 'Authentication service temporarily unavailable.',
    }
  }

  // Support signing in with EITHER email address OR @username
  let lookupUsername: string | null = null
  if (trimmed.includes('@') && isValidEmail(trimmed)) {
    lookupUsername = await findUsernameByEmail(trimmed)
    if (!lookupUsername) {
      // Legacy fallback: accounts registered before separate email fields where username was normalized from email
      const legacyU = normalizeUsername(trimmed)
      if (legacyU.length >= 2 && legacyU.length <= 32) {
        lookupUsername = legacyU
      }
    }
  } else {
    const cleanU = normalizeUsername(trimmed)
    if (cleanU.length < 2 || cleanU.length > 32) {
      return {
        ok: false,
        status: 400,
        error: 'Enter a valid username (2–32 characters) or email address.',
      }
    }
    lookupUsername = cleanU
  }

  let record: StoredUser | null = null
  if (lookupUsername) {
    if (!isRedisConfigured()) {
      record = memUsers.get(lookupUsername) ?? null
    } else {
      const res = await redisCommandResult<string>(['get', `${USER_KEY_PREFIX}${lookupUsername}`])
      if (!res.ok) {
        return { ok: false, status: 503, error: 'Authentication service temporarily unavailable.' }
      }
      if (res.result) {
        try {
          record = JSON.parse(res.result) as StoredUser
        } catch {
          record = null
        }
      }
    }
  }

  if (!record) {
    // Equalize scrypt work so non-existent usernames don't short-circuit faster than real accounts
    await hashPassword(password, '00000000000000000000000000000000').catch(() => {})
    void recordAdminMetric('auth_fail')
    return {
      ok: false,
      status: 401,
      error: 'Invalid username/email or password.',
    }
  }

  if (!(await verifyPassword(password, record.salt, record.passwordHash))) {
    void recordAdminMetric('auth_fail')
    return { ok: false, status: 401, error: 'Invalid username/email or password.' }
  }

  if (record.disabled) {
    return { ok: false, status: 403, error: 'Account is suspended by administrator.' }
  }

  // If user logged in with an email address (or their displayName is an email) and record.email
  // was not yet populated, auto-backfill record.email so they are never asked to add it again.
  if (!record.email) {
    const inferredEmail = isValidEmail(trimmed)
      ? normalizeEmail(trimmed)
      : isValidEmail(record.displayName)
        ? normalizeEmail(record.displayName)
        : undefined
    if (inferredEmail) {
      const claim = await claimUniqueEmail(inferredEmail, record.username)
      if (claim.ok) {
        const updated: StoredUser = { ...record, email: inferredEmail }
        if (isRedisConfigured()) {
          void redisCommandResult(['SET', `${USER_KEY_PREFIX}${record.username}`, JSON.stringify(updated)])
        } else {
          memUsers.set(record.username, updated)
        }
      }
    }
  }

  return { ok: true, user: { username: record.username, displayName: record.displayName } }
}

export async function getStoredUserDisplayName(username: string): Promise<string | null> {
  const clean = normalizeUsername(username)
  if (!clean) return null
  if (!isRedisConfigured()) {
    return memUsers.get(clean)?.displayName ?? null
  }
  const res = await redisCommandResult<string>(['get', `${USER_KEY_PREFIX}${clean}`])
  if (!res.ok || !res.result) return null
  try {
    const parsed = JSON.parse(res.result) as Partial<StoredUser>
    return typeof parsed.displayName === 'string' && parsed.displayName.trim()
      ? parsed.displayName.trim()
      : null
  } catch {
    return null
  }
}

export async function isAdminRecoveryUsed(): Promise<boolean> {
  if (!isRedisConfigured()) {
    return memAdminRecoveryUsed
  }
  const res = await redisCommandResult<string | null>(['get', ADMIN_RECOVERY_USED_KEY])
  return Boolean(res.ok && res.result)
}

export async function recoverAdminUserPassword(newPassword: string): Promise<AuthUserResult> {
  if (typeof newPassword !== 'string' || newPassword.length < MIN_SIGNUP_PASSWORD_LENGTH || newPassword.length > 128) {
    return { ok: false, status: 400, error: `Password must be ${MIN_SIGNUP_PASSWORD_LENGTH}–128 characters.` }
  }

  const salt = randomBytes(16).toString('hex')
  const passwordHash = await hashPassword(newPassword, salt)

  if (!isRedisConfigured()) {
    if (isFailClosedMode()) {
      return { ok: false, status: 503, error: 'Account service temporarily unavailable.' }
    }
    if (memAdminRecoveryUsed) {
      return {
        ok: false,
        status: 409,
        code: 'recovery-already-used',
        error: 'One-time account recovery has already been used.',
      }
    }
    memAdminRecoveryUsed = true
    const existing = memUsers.get(ADMIN_RECOVERY_USERNAME)
    const updated: StoredUser = {
      username: ADMIN_RECOVERY_USERNAME,
      displayName: existing?.displayName || ADMIN_RECOVERY_DISPLAY_NAME,
      salt,
      passwordHash,
      createdAt: existing?.createdAt || new Date().toISOString(),
    }
    memUsers.set(ADMIN_RECOVERY_USERNAME, updated)
    return { ok: true, user: { username: updated.username, displayName: updated.displayName } }
  }

  const claim = await redisCommandResult<string | null>([
    'set',
    ADMIN_RECOVERY_USED_KEY,
    new Date().toISOString(),
    'NX',
  ])
  if (!claim.ok) {
    return { ok: false, status: 503, error: 'Account service temporarily unavailable.' }
  }
  if (claim.result !== 'OK') {
    return {
      ok: false,
      status: 409,
      code: 'recovery-already-used',
      error: 'One-time account recovery has already been used.',
    }
  }

  const userKey = `${USER_KEY_PREFIX}${ADMIN_RECOVERY_USERNAME}`
  const existingRes = await redisCommandResult<string | null>(['get', userKey])
  if (!existingRes.ok) {
    await redisCommandResult(['del', ADMIN_RECOVERY_USED_KEY])
    return { ok: false, status: 503, error: 'Account service temporarily unavailable.' }
  }

  let existing: Partial<StoredUser> | null = null
  if (existingRes.result) {
    try {
      existing = JSON.parse(existingRes.result) as Partial<StoredUser>
    } catch {
      existing = null
    }
  }

  const updated: StoredUser = {
    username: ADMIN_RECOVERY_USERNAME,
    displayName:
      typeof existing?.displayName === 'string' && existing.displayName.trim()
        ? existing.displayName.trim()
        : ADMIN_RECOVERY_DISPLAY_NAME,
    salt,
    passwordHash,
    createdAt:
      typeof existing?.createdAt === 'string' && existing.createdAt
        ? existing.createdAt
        : new Date().toISOString(),
  }

  const saveRes = await redisCommandResult<string>(['set', userKey, JSON.stringify(updated)])
  if (!saveRes.ok || saveRes.result !== 'OK') {
    await redisCommandResult(['del', ADMIN_RECOVERY_USED_KEY])
    return { ok: false, status: 503, error: 'Account service temporarily unavailable.' }
  }

  return { ok: true, user: { username: updated.username, displayName: updated.displayName } }
}

export type SafeUserSummary = {
  userId?: string
  username: string
  displayName: string
  avatarUrl?: string
  email?: string
  emailVerified?: boolean
  emailVerifiedAt?: string
  createdAt: string
  cvUsedThisMonth: number
  cvMonthlyLimit: number
  portfolioCredits?: number
  portfoliosCount?: number
  disabled?: boolean
}

export type UserEmailFilter = 'all' | 'verified' | 'unverified' | 'missing'

export type UserPortfolioSummaryStats = {
  totalPortfolios: number
  usersWithPortfolios: number
  portfoliosWithPhoto: number
  totalHtmlBytes: number
  totalCreditsRemaining: number
  usersWithCredits: number
  dailyCounts: Record<string, number>
}

export async function listSafeUsersPage(opts?: {
  query?: string
  page?: number
  limit?: number
  cvMonthlyLimit?: number
  status?: 'all' | 'zero' | 'partial' | 'maxed'
  emailStatus?: UserEmailFilter
  sort?: 'name' | 'createdAt' | 'quota'
  dir?: 'asc' | 'desc'
}): Promise<{
  users: SafeUserSummary[]
  total: number
  page: number
  limit: number
  quotaDistribution: { zero: number; partial: number; maxed: number }
  emailDistribution: { verified: number; unverified: number; missing: number }
  portfolioStats: UserPortfolioSummaryStats
}> {
  const page = Math.max(1, Math.min(100, opts?.page ?? 1))
  const limit = Math.max(1, Math.min(50, opts?.limit ?? 20))
  const q = (opts?.query ?? '').trim().toLowerCase()
  const cvLimit = opts?.cvMonthlyLimit ?? 1
  const statusFilter = opts?.status ?? 'all'
  const emailFilter: UserEmailFilter = opts?.emailStatus ?? 'all'
  const sortField = opts?.sort ?? 'createdAt'
  const sortDir = opts?.dir === 'asc' ? 1 : -1
  const month = utcMonthKey()
  const emptyPortfolioStats = (): UserPortfolioSummaryStats => ({
    totalPortfolios: 0,
    usersWithPortfolios: 0,
    portfoliosWithPhoto: 0,
    totalHtmlBytes: 0,
    totalCreditsRemaining: 0,
    usersWithCredits: 0,
    dailyCounts: {},
  })

  if (!isRedisConfigured()) {
    const emailDistribution = { verified: 0, unverified: 0, missing: 0 }
    const memAll = Array.from(memUsers.values())
    for (const u of memAll) {
      const em = resolveStoredUserEmail(u)
      if (!em) emailDistribution.missing++
      else if (u.emailVerified) emailDistribution.verified++
      else emailDistribution.unverified++
    }
    const all = memAll
      .filter((u) => {
        const em = resolveStoredUserEmail(u)
        const matchesQ =
          !q ||
          u.username.includes(q) ||
          u.displayName.toLowerCase().includes(q) ||
          (em && em.toLowerCase().includes(q))
        const matchesEmail =
          emailFilter === 'all' ||
          (emailFilter === 'verified' && Boolean(em && u.emailVerified)) ||
          (emailFilter === 'unverified' && Boolean(em && !u.emailVerified)) ||
          (emailFilter === 'missing' && !em)
        return Boolean(matchesQ && matchesEmail)
      })
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    const total = all.length
    const portfolioStats = emptyPortfolioStats()
    for (const u of all) {
      const c = await getPortfolioCredits(u.username)
      if (c > 0) {
        portfolioStats.totalCreditsRemaining += c
        portfolioStats.usersWithCredits++
      }
    }
    const slice = await Promise.all(
      all.slice((page - 1) * limit, page * limit).map(async (u) => ({
        username: u.username,
        displayName: u.displayName,
        email: resolveStoredUserEmail(u),
        emailVerified: Boolean(u.emailVerified),
        emailVerifiedAt: u.emailVerifiedAt,
        createdAt: u.createdAt,
        cvUsedThisMonth: 0,
        cvMonthlyLimit: cvLimit,
        portfolioCredits: await getPortfolioCredits(u.username),
        portfoliosCount: 0,
      }))
    )
    return {
      users: slice,
      total,
      page,
      limit,
      quotaDistribution: { zero: total, partial: 0, maxed: 0 },
      emailDistribution,
      portfolioStats,
    }
  }

  // Prefer the O(log N) ZSET index; backfill once from a capped SCAN if empty.
  let usernames: string[] = []
  const zRes = await redisCommandResult<string[]>(['ZREVRANGE', USERS_INDEX_KEY, '0', '1999'])
  if (zRes.ok && Array.isArray(zRes.result) && zRes.result.length > 0) {
    usernames = zRes.result
  } else {
    let cursor = '0'
    const discovered: string[] = []
    for (let step = 0; step < 5; step++) {
      const scanRes = await redisCommandResult<[string, string[]]>(['SCAN', cursor, 'MATCH', `${USER_KEY_PREFIX}*`, 'COUNT', '100'])
      if (!scanRes.ok || !Array.isArray(scanRes.result)) break
      cursor = scanRes.result[0]
      const keys = scanRes.result[1] ?? []
      for (const k of keys) {
        if (k.endsWith(':recovery_used')) continue
        const uname = k.slice(USER_KEY_PREFIX.length)
        if (uname && !discovered.includes(uname)) discovered.push(uname)
      }
      if (cursor === '0' || discovered.length >= 250) break
    }
    usernames = discovered
  }

  if (usernames.length === 0) {
    return {
      users: [],
      total: 0,
      page,
      limit,
      quotaDistribution: { zero: 0, partial: 0, maxed: 0 },
      emailDistribution: { verified: 0, unverified: 0, missing: 0 },
      portfolioStats: emptyPortfolioStats(),
    }
  }

  // Batch all 8 keys per user using chunked MGET commands (1 billable cmd per 30 users
  // instead of 8 billable GET commands per user — ~99.5% fewer Upstash commands).
  const allKeys: string[] = []
  for (const u of usernames) {
    const devHash = hmacIdentifier('usr', u)
    allKeys.push(
      `${USER_KEY_PREFIX}${u}`,
      `aihunt:cv:m:${month}:dev:${devHash}`,
      cvBonusQuotaKey(devHash),
      cvPromoBonusQuotaKey(devHash),
      portfolioCreditKey(u),
      promoPortfolioCreditKey(u),
      `aihunt:portfolios:${devHash}`,
      `aihunt:user:profile:v1:${u}`
    )
  }
  const MGET_CHUNK_KEYS = 240 // 30 users * 8 keys per single MGET command
  const mgetCmds: string[][] = []
  for (let offset = 0; offset < allKeys.length; offset += MGET_CHUNK_KEYS) {
    mgetCmds.push(['MGET', ...allKeys.slice(offset, offset + MGET_CHUNK_KEYS)])
  }
  const pipe = await redisPipeline(mgetCmds)
  const flatValues: unknown[] = []
  for (const entry of pipe) {
    if (Array.isArray(entry?.result)) {
      for (const val of entry.result) flatValues.push(val)
    }
  }
  const summaries: SafeUserSummary[] = []
  const zaddCmds: string[][] = []
  const quotaDistribution = { zero: 0, partial: 0, maxed: 0 }
  const emailDistribution = { verified: 0, unverified: 0, missing: 0 }
  const portfolioStats = emptyPortfolioStats()

  if (flatValues.length > 0) {
    for (let i = 0; i < usernames.length; i++) {
      const rawUser = flatValues[i * 8]
      const rawCv = flatValues[i * 8 + 1]
      const rawBonus = flatValues[i * 8 + 2]
      const rawPromoBonus = flatValues[i * 8 + 3]
      const rawPortfolioCredits = flatValues[i * 8 + 4]
      const rawPromoPortfolioCredits = flatValues[i * 8 + 5]
      const rawPortfolios = flatValues[i * 8 + 6]
      const rawProfile = flatValues[i * 8 + 7]
      if (typeof rawUser !== 'string') continue
      try {
        const parsed = JSON.parse(rawUser) as Partial<StoredUser>
        let avatarUrl: string | undefined
        if (typeof rawProfile === 'string' && rawProfile.trim()) {
          try {
            const prof = JSON.parse(rawProfile) as { avatarUrl?: unknown }
            if (typeof prof?.avatarUrl === 'string' && prof.avatarUrl.trim()) {
              avatarUrl = prof.avatarUrl.trim()
            }
          } catch {}
        }
        const uname = typeof parsed.username === 'string' ? parsed.username : usernames[i]!
        const displayName =
          typeof parsed.displayName === 'string' && parsed.displayName.trim()
            ? parsed.displayName.trim()
            : uname
        const createdAt = typeof parsed.createdAt === 'string' ? parsed.createdAt : ''
        const cvUsed = Math.max(0, Number.parseInt(String(rawCv ?? '0'), 10) || 0)
        const bonusCredits =
          Math.max(0, Number.parseInt(String(rawBonus ?? '0'), 10) || 0) +
          Math.max(0, Number.parseInt(String(rawPromoBonus ?? '0'), 10) || 0)
        const effectiveLimit = cvLimit + bonusCredits
        const portfolioCredits =
          Math.max(0, Number.parseInt(String(rawPortfolioCredits ?? '0'), 10) || 0) +
          Math.max(0, Number.parseInt(String(rawPromoPortfolioCredits ?? '0'), 10) || 0)
        if (portfolioCredits > 0) {
          portfolioStats.totalCreditsRemaining += portfolioCredits
          portfolioStats.usersWithCredits++
        }
        let portfoliosCount = 0
        if (typeof rawPortfolios === 'string' && rawPortfolios.trim()) {
          try {
            const pList = JSON.parse(rawPortfolios) as Array<{ hasPhoto?: boolean; bytes?: number; createdAt?: number }>
            if (Array.isArray(pList)) {
              portfoliosCount = pList.length
              if (pList.length > 0) {
                portfolioStats.usersWithPortfolios++
                portfolioStats.totalPortfolios += pList.length
                for (const item of pList) {
                  if (item?.hasPhoto) portfolioStats.portfoliosWithPhoto++
                  if (typeof item?.bytes === 'number' && Number.isFinite(item.bytes)) {
                    portfolioStats.totalHtmlBytes += Math.max(0, item.bytes)
                  }
                  if (typeof item?.createdAt === 'number' && Number.isFinite(item.createdAt) && item.createdAt > 0) {
                    const day = new Date(item.createdAt).toISOString().slice(0, 10)
                    portfolioStats.dailyCounts[day] = (portfolioStats.dailyCounts[day] ?? 0) + 1
                  }
                }
              }
            }
          } catch {}
        }

        if (cvUsed <= 0) quotaDistribution.zero++
        else if (cvUsed >= effectiveLimit) quotaDistribution.maxed++
        else quotaDistribution.partial++

        if ((!zRes.ok || !zRes.result?.length) && uname) {
          zaddCmds.push(['ZADD', USERS_INDEX_KEY, String(Date.parse(createdAt) || Date.now()), uname])
        }

        const aihId = `AIH-${hmacIdentifier('usr', uname).slice(0, 6).toUpperCase()}`
        const resolvedEmail = resolveStoredUserEmail(parsed)
        const isEmailVerified = Boolean(resolvedEmail && parsed.emailVerified)
        if (!resolvedEmail) emailDistribution.missing++
        else if (isEmailVerified) emailDistribution.verified++
        else emailDistribution.unverified++

        const matchesQuery =
          !q ||
          uname.includes(q) ||
          displayName.toLowerCase().includes(q) ||
          aihId.toLowerCase().includes(q) ||
          (resolvedEmail ? resolvedEmail.toLowerCase().includes(q) : false)
        const matchesStatus =
          statusFilter === 'all' ||
          (statusFilter === 'zero' && cvUsed === 0) ||
          (statusFilter === 'partial' && cvUsed > 0 && cvUsed < effectiveLimit) ||
          (statusFilter === 'maxed' && cvUsed >= effectiveLimit)
        const matchesEmail =
          emailFilter === 'all' ||
          (emailFilter === 'verified' && isEmailVerified) ||
          (emailFilter === 'unverified' && Boolean(resolvedEmail && !isEmailVerified)) ||
          (emailFilter === 'missing' && !resolvedEmail)

        if (matchesQuery && matchesStatus && matchesEmail) {
          summaries.push({
            userId: aihId,
            username: uname,
            displayName,
            ...(avatarUrl ? { avatarUrl } : {}),
            email: resolvedEmail,
            emailVerified: isEmailVerified,
            emailVerifiedAt: parsed.emailVerifiedAt,
            createdAt,
            cvUsedThisMonth: cvUsed,
            cvMonthlyLimit: effectiveLimit,
            portfolioCredits,
            portfoliosCount,
            disabled: Boolean(parsed.disabled),
          })
        }
      } catch {
        /* ignore malformed entry */
      }
    }
  }

  if (zaddCmds.length > 0) {
    void redisPipeline(zaddCmds).catch(() => null)
  }

  summaries.sort((a, b) => {
    if (sortField === 'name') return a.displayName.localeCompare(b.displayName) * sortDir
    if (sortField === 'quota') return (a.cvUsedThisMonth - b.cvUsedThisMonth) * sortDir
    return ((Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0)) * sortDir
  })
  const total = summaries.length
  const users = summaries.slice((page - 1) * limit, page * limit)
  return { users, total, page, limit, quotaDistribution, emailDistribution, portfolioStats }
}

export async function updateUserByAdmin(input: {
  username: string
  displayName?: string
  email?: string
  disabled?: boolean
}): Promise<{ ok: true; username: string; displayName: string; email?: string; disabled: boolean } | { ok: false; error: string }> {
  const uname = normalizeUsername(input.username)
  const nextDisplayName = typeof input.displayName === 'string' ? input.displayName.trim().slice(0, 60) : undefined
  const rawNextEmail = typeof input.email === 'string' ? input.email.trim().slice(0, 120) : undefined
  if (!uname || uname.length < 2) {
    return { ok: false, error: 'Invalid username.' }
  }
  if (nextDisplayName !== undefined && !nextDisplayName) {
    return { ok: false, error: 'Display name is required.' }
  }
  const normalizedNextEmail =
    rawNextEmail === undefined
      ? undefined
      : rawNextEmail === ''
        ? ''
        : isValidEmail(rawNextEmail)
          ? normalizeEmail(rawNextEmail)
          : null
  if (normalizedNextEmail === null) {
    return { ok: false, error: 'Please enter a valid email address.' }
  }

  const parsed = await readStoredUser(uname)
  if (!parsed) {
    return { ok: false, error: 'User not found.' }
  }

  const prevEmail = resolveStoredUserEmail(parsed)
  const emailChanged =
    normalizedNextEmail !== undefined &&
    (normalizedNextEmail || undefined) !== prevEmail

  if (emailChanged && normalizedNextEmail) {
    const emailClaim = await claimUniqueEmail(normalizedNextEmail, uname)
    if (!emailClaim.ok) {
      return { ok: false, error: emailClaim.error }
    }
  }

  const updated: StoredUser = {
    ...parsed,
    displayName: nextDisplayName ?? parsed.displayName,
    email: normalizedNextEmail !== undefined ? normalizedNextEmail || undefined : parsed.email,
    ...(emailChanged ? { emailVerified: false, emailVerifiedAt: undefined } : {}),
    disabled: typeof input.disabled === 'boolean' ? input.disabled : parsed.disabled,
  }
  const saved = await saveStoredUser(updated)
  if (!saved) {
    if (emailChanged && normalizedNextEmail) {
      await releaseEmailClaim(normalizedNextEmail, uname)
    }
    return { ok: false, error: 'Failed to update user.' }
  }

  if (emailChanged && prevEmail) {
    await releaseEmailClaim(prevEmail, uname)
  }
  if (emailChanged) {
    if (isRedisConfigured()) {
      await redisCommandResult(['DEL', `${AUTH_VERIFY_PREFIX}${uname}`]).catch(() => null)
    } else {
      memVerifyCodes.delete(uname)
    }
  }
  if (typeof input.disabled === 'boolean') {
    if (input.disabled) await revokeUserSessions(uname)
    else await unrevokeUserSessions(uname)
  }
  return {
    ok: true,
    username: uname,
    displayName: updated.displayName,
    email: updated.email,
    disabled: Boolean(updated.disabled),
  }
}

export async function getStoredUserEmail(username: string): Promise<string | undefined> {
  const uname = normalizeUsername(username)
  if (!uname || uname.length < 2) return undefined
  if (isRedisConfigured()) {
    const res = await redisCommandResult<string>(['GET', `${USER_KEY_PREFIX}${uname}`])
    if (!res.ok || typeof res.result !== 'string') return undefined
    try {
      const parsed = JSON.parse(res.result) as StoredUser
      return resolveStoredUserEmail(parsed)
    } catch {
      return undefined
    }
  }
  const mem = memUsers.get(uname)
  return resolveStoredUserEmail(mem)
}

export async function updateOwnUserEmail(
  username: string,
  rawEmail: string
): Promise<{ ok: true; email: string } | { ok: false; error: string }> {
  const uname = normalizeUsername(username)
  if (!uname || uname.length < 2) {
    return { ok: false, error: 'Invalid account.' }
  }
  const email = normalizeEmail(rawEmail)
  if (!isValidEmail(email)) {
    return { ok: false, error: 'Please enter a valid email address.' }
  }

  if (isRedisConfigured()) {
    const key = `${USER_KEY_PREFIX}${uname}`
    const res = await redisCommandResult<string>(['GET', key])
    if (!res.ok || typeof res.result !== 'string') {
      return { ok: false, error: 'Account record not found.' }
    }
    try {
      const parsed = JSON.parse(res.result) as StoredUser
      if (parsed.disabled) {
        return { ok: false, error: 'This account is disabled.' }
      }
      const prevEmail = resolveStoredUserEmail(parsed)
      const emailChanged = prevEmail !== email
      const emailClaim = await claimUniqueEmail(email, uname)
      if (!emailClaim.ok) {
        return { ok: false, error: emailClaim.error }
      }
      const updated: StoredUser = {
        ...parsed,
        email,
        ...(emailChanged ? { emailVerified: false, emailVerifiedAt: undefined } : {}),
      }
      const saveRes = await redisCommandResult(['SET', key, JSON.stringify(updated)])
      if (!saveRes.ok) {
        if (emailChanged) await releaseEmailClaim(email, uname)
        return { ok: false, error: 'Failed to save email. Please try again.' }
      }
      if (prevEmail && emailChanged) {
        await releaseEmailClaim(prevEmail, uname)
      }
      if (emailChanged) {
        await redisCommandResult(['DEL', `${AUTH_VERIFY_PREFIX}${uname}`]).catch(() => null)
      }
      return { ok: true, email }
    } catch {
      return { ok: false, error: 'Corrupted account record.' }
    }
  }

  const mem = memUsers.get(uname)
  const prevEmail = resolveStoredUserEmail(mem)
  const emailChanged = prevEmail !== email
  const emailClaim = await claimUniqueEmail(email, uname)
  if (!emailClaim.ok) {
    return { ok: false, error: emailClaim.error }
  }
  if (!mem) {
    // Dev/in-memory fallback for local preview accounts
    memUsers.set(uname, {
      username: uname,
      displayName: uname,
      email,
      emailVerified: false,
      salt: '',
      passwordHash: '',
      createdAt: new Date().toISOString(),
    })
    return { ok: true, email }
  }
  memUsers.set(uname, {
    ...mem,
    email,
    ...(emailChanged ? { emailVerified: false, emailVerifiedAt: undefined } : {}),
  })
  if (prevEmail && emailChanged) {
    await releaseEmailClaim(prevEmail, uname)
  }
  if (emailChanged) {
    memVerifyCodes.delete(uname)
  }
  return { ok: true, email }
}

export async function deleteUserByAdmin(
  rawUsername: string
): Promise<{ ok: true; username: string } | { ok: false; error: string }> {
  const uname = normalizeUsername(rawUsername)
  if (!uname || uname.length < 2) {
    return { ok: false, error: 'Invalid username.' }
  }

  const existingEmail = await getStoredUserEmail(uname)
  await Promise.allSettled([
    deleteAllUserPortfolios(uname),
    deleteUserChatHistory(uname),
    purgeUserMentoringData(uname),
  ])
  await revokeUserSessions(uname)

  if (isRedisConfigured()) {
    const key = `${USER_KEY_PREFIX}${uname}`
    const devHash = hmacIdentifier('usr', uname)
    const now = new Date()
    const month = utcMonthKey(now)
    await redisPipeline([
      ['DEL', key],
      ['ZREM', USERS_INDEX_KEY, uname],
      ['DEL', portfolioCreditKey(uname)],
      ['DEL', promoPortfolioCreditKey(uname)],
      ['DEL', cvBonusQuotaKey(devHash)],
      ['DEL', cvPromoBonusQuotaKey(devHash)],
      ['DEL', `aihunt:cv:m:${month}:dev:${devHash}`],
      ['DEL', cvCreditPurchaseKey(uname, now)],
      ['DEL', portfolioPurchaseKey(uname, now)],
      ['DEL', `aihunt:user:profile:v1:${uname}`],
      ['DEL', `aihunt:roadmaps:v1:${uname}`],
      ['SREM', 'aihunt:roadmaps:owners:v1', uname],
      ['DEL', `${AUTH_VERIFY_PREFIX}${uname}`],
      ['DEL', `${AUTH_RESET_PREFIX}${uname}`],
      ['DEL', `aihunt:email:user:v1:${month}:${uname}`],
    ])
    await releaseEmailClaim(existingEmail, uname)
    return { ok: true, username: uname }
  }

  if (!memUsers.has(uname)) {
    return { ok: false, error: 'User not found.' }
  }
  memUsers.delete(uname)
  memVerifyCodes.delete(uname)
  memResetCodes.delete(uname)
  for (const [dHash, boundUser] of memDeviceAccounts.entries()) {
    if (boundUser === uname) memDeviceAccounts.delete(dHash)
  }
  await releaseEmailClaim(existingEmail, uname)
  return { ok: true, username: uname }
}

const AUTH_VERIFY_PREFIX = 'aihunt:auth:verify:'
const AUTH_RESET_PREFIX = 'aihunt:auth:reset:'
const OTP_TTL_SECONDS = 15 * 60 // 15 minutes
const OTP_MAX_ATTEMPTS = 5

type StoredOtpRecord = {
  codeHash: string
  email: string
  attempts: number
  expiresAt: number
}

const memVerifyCodes = new Map<string, StoredOtpRecord>()
const memResetCodes = new Map<string, StoredOtpRecord>()

function hashOtpCode(scope: 'verify' | 'reset', username: string, code: string): string {
  return hmacIdentifier('usr', `otp:${scope}:${username}:${code}`)
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8')
  const bb = Buffer.from(b, 'utf8')
  return ba.length === bb.length && timingSafeEqual(ba, bb)
}

async function readStoredUser(username: string): Promise<StoredUser | null> {
  const uname = normalizeUsername(username)
  if (!uname || uname.length < 2) return null
  if (isRedisConfigured()) {
    const res = await redisCommandResult<string>(['GET', `${USER_KEY_PREFIX}${uname}`])
    if (!res.ok || typeof res.result !== 'string') return null
    try {
      return JSON.parse(res.result) as StoredUser
    } catch {
      return null
    }
  }
  return memUsers.get(uname) ?? null
}

async function saveStoredUser(user: StoredUser): Promise<boolean> {
  if (isRedisConfigured()) {
    const res = await redisCommandResult<string>([
      'SET',
      `${USER_KEY_PREFIX}${user.username}`,
      JSON.stringify(user),
    ])
    return res.ok && res.result === 'OK'
  }
  memUsers.set(user.username, user)
  return true
}

export async function findUsernameByEmail(rawEmail: string): Promise<string | null> {
  const email = normalizeEmail(rawEmail)
  if (!isValidEmail(email)) return null
  if (isRedisConfigured()) {
    const res = await redisCommandResult<string>(['GET', `${EMAIL_INDEX_PREFIX}${email}`])
    if (res.ok && typeof res.result === 'string' && res.result.trim()) {
      return normalizeUsername(res.result)
    }
    return null
  }
  const direct = memEmails.get(email)
  if (direct) return direct
  for (const [uname, u] of memUsers) {
    if (resolveStoredUserEmail(u) === email) return uname
  }
  return null
}

export async function getUserEmailStatus(username: string): Promise<{
  email?: string
  emailVerified: boolean
  emailVerifiedAt?: string
}> {
  const user = await readStoredUser(username)
  if (!user) return { emailVerified: false }
  return {
    email: resolveStoredUserEmail(user),
    emailVerified: Boolean(user.emailVerified),
    emailVerifiedAt: user.emailVerifiedAt,
  }
}

export async function createEmailVerificationCode(
  username: string
): Promise<
  | { ok: true; username: string; displayName: string; email: string; code: string }
  | { ok: false; error: string; status: number }
> {
  const user = await readStoredUser(username)
  if (!user || user.disabled) {
    return { ok: false, error: 'Account not found.', status: 404 }
  }
  const email = resolveStoredUserEmail(user)
  if (!email) {
    return { ok: false, error: 'Add an email address to your account first.', status: 400 }
  }
  if (user.emailVerified) {
    return { ok: false, error: 'Your email address is already verified.', status: 409 }
  }
  const code = String(randomInt(100000, 1000000))
  const rec: StoredOtpRecord = {
    codeHash: hashOtpCode('verify', user.username, code),
    email,
    attempts: 0,
    expiresAt: Date.now() + OTP_TTL_SECONDS * 1000,
  }
  if (isRedisConfigured()) {
    const res = await redisCommandResult<string>([
      'SET',
      `${AUTH_VERIFY_PREFIX}${user.username}`,
      JSON.stringify(rec),
      'EX',
      String(OTP_TTL_SECONDS),
    ])
    if (!res.ok) return { ok: false, error: 'Verification service temporarily unavailable.', status: 503 }
  } else {
    memVerifyCodes.set(user.username, rec)
  }
  return { ok: true, username: user.username, displayName: user.displayName, email, code }
}

export async function verifyEmailCode(
  username: string,
  rawCode: string
): Promise<{ ok: true; email: string } | { ok: false; error: string; status: number }> {
  const uname = normalizeUsername(username)
  const code = rawCode.trim().replace(/\s+/g, '')
  if (!/^\d{6}$/.test(code)) {
    return { ok: false, error: 'Enter the 6-digit verification code from your email.', status: 400 }
  }

  let rec: StoredOtpRecord | null = null
  const key = `${AUTH_VERIFY_PREFIX}${uname}`
  if (isRedisConfigured()) {
    const res = await redisCommandResult<string>(['GET', key])
    if (res.ok && typeof res.result === 'string') {
      try {
        rec = JSON.parse(res.result) as StoredOtpRecord
      } catch {
        rec = null
      }
    }
  } else {
    rec = memVerifyCodes.get(uname) ?? null
  }

  if (!rec || Date.now() > rec.expiresAt) {
    return { ok: false, error: 'Verification code expired or not found. Request a new code.', status: 400 }
  }
  if (rec.attempts >= OTP_MAX_ATTEMPTS) {
    return { ok: false, error: 'Too many invalid attempts. Request a new verification code.', status: 429 }
  }

  const candidateHash = hashOtpCode('verify', uname, code)
  if (!timingSafeHexEqual(candidateHash, rec.codeHash)) {
    rec.attempts += 1
    if (isRedisConfigured()) {
      const ttlLeft = Math.max(30, Math.ceil((rec.expiresAt - Date.now()) / 1000))
      await redisCommandResult(['SET', key, JSON.stringify(rec), 'EX', String(ttlLeft)]).catch(() => null)
    } else {
      memVerifyCodes.set(uname, rec)
    }
    return { ok: false, error: 'Invalid verification code. Please try again.', status: 400 }
  }

  const user = await readStoredUser(uname)
  if (!user || user.disabled) {
    return { ok: false, error: 'Account not found.', status: 404 }
  }
  const updated: StoredUser = {
    ...user,
    email: rec.email,
    emailVerified: true,
    emailVerifiedAt: new Date().toISOString(),
  }
  const saved = await saveStoredUser(updated)
  if (!saved) {
    return { ok: false, error: 'Could not save verification status.', status: 503 }
  }
  if (isRedisConfigured()) {
    await redisCommandResult(['DEL', key]).catch(() => null)
  } else {
    memVerifyCodes.delete(uname)
  }
  return { ok: true, email: rec.email }
}

export async function createAccountRecoveryCode(
  rawIdentifier: string
): Promise<{ username: string; displayName: string; email: string; code: string } | null> {
  const trimmed = rawIdentifier.trim()
  if (!trimmed) return null

  let uname: string | null = null
  if (trimmed.includes('@')) {
    uname = await findUsernameByEmail(trimmed)
  } else {
    uname = normalizeUsername(trimmed)
  }
  if (!uname || uname.length < 2) return null

  const user = await readStoredUser(uname)
  if (!user || user.disabled) return null
  const email = resolveStoredUserEmail(user)
  if (!email) return null

  const code = String(randomInt(100000, 1000000))
  const rec: StoredOtpRecord = {
    codeHash: hashOtpCode('reset', user.username, code),
    email,
    attempts: 0,
    expiresAt: Date.now() + OTP_TTL_SECONDS * 1000,
  }
  if (isRedisConfigured()) {
    const res = await redisCommandResult<string>([
      'SET',
      `${AUTH_RESET_PREFIX}${user.username}`,
      JSON.stringify(rec),
      'EX',
      String(OTP_TTL_SECONDS),
    ])
    if (!res.ok) return null
  } else {
    memResetCodes.set(user.username, rec)
  }
  return { username: user.username, displayName: user.displayName, email, code }
}

export async function resetPasswordWithRecoveryCode(
  rawIdentifier: string,
  rawCode: string,
  newPassword: string
): Promise<{ ok: true; username: string } | { ok: false; error: string; status: number }> {
  const pwdCheck = validateStrongPassword(newPassword)
  if (!pwdCheck.ok) {
    return { ok: false, error: pwdCheck.error, status: 400 }
  }
  const code = rawCode.trim().replace(/\s+/g, '')
  if (!/^\d{6}$/.test(code)) {
    return { ok: false, error: 'Enter the 6-digit recovery code sent to your email.', status: 400 }
  }

  const trimmed = rawIdentifier.trim()
  const uname = trimmed.includes('@')
    ? await findUsernameByEmail(trimmed)
    : normalizeUsername(trimmed)
  if (!uname || uname.length < 2) {
    return { ok: false, error: 'Invalid or expired recovery code.', status: 400 }
  }

  const key = `${AUTH_RESET_PREFIX}${uname}`
  let rec: StoredOtpRecord | null = null
  if (isRedisConfigured()) {
    const res = await redisCommandResult<string>(['GET', key])
    if (res.ok && typeof res.result === 'string') {
      try {
        rec = JSON.parse(res.result) as StoredOtpRecord
      } catch {
        rec = null
      }
    }
  } else {
    rec = memResetCodes.get(uname) ?? null
  }

  if (!rec || Date.now() > rec.expiresAt) {
    return { ok: false, error: 'Recovery code expired or not found. Request a new code.', status: 400 }
  }
  if (rec.attempts >= OTP_MAX_ATTEMPTS) {
    return { ok: false, error: 'Too many invalid attempts. Request a new recovery code.', status: 429 }
  }

  const candidateHash = hashOtpCode('reset', uname, code)
  if (!timingSafeHexEqual(candidateHash, rec.codeHash)) {
    rec.attempts += 1
    if (isRedisConfigured()) {
      const ttlLeft = Math.max(30, Math.ceil((rec.expiresAt - Date.now()) / 1000))
      await redisCommandResult(['SET', key, JSON.stringify(rec), 'EX', String(ttlLeft)]).catch(() => null)
    } else {
      memResetCodes.set(uname, rec)
    }
    return { ok: false, error: 'Invalid recovery code. Please check your email and try again.', status: 400 }
  }

  const user = await readStoredUser(uname)
  if (!user || user.disabled) {
    return { ok: false, error: 'Account unavailable.', status: 404 }
  }

  const salt = randomBytes(16).toString('hex')
  const derived = await scryptAsync(newPassword, salt, 64, SCRYPT_OPTIONS)
  const updated: StoredUser = {
    ...user,
    salt,
    passwordHash: derived.toString('hex'),
    emailVerified: true,
    emailVerifiedAt: user.emailVerifiedAt || new Date().toISOString(),
  }
  const saved = await saveStoredUser(updated)
  if (!saved) {
    return { ok: false, error: 'Could not update password. Please try again.', status: 503 }
  }

  if (isRedisConfigured()) {
    await redisCommandResult(['DEL', key]).catch(() => null)
  } else {
    memResetCodes.delete(uname)
  }
  // Invalidate every existing session issued BEFORE this reset, while allowing immediate new logins
  await revokeUserSessionsBeforeNow(uname)

  return { ok: true, username: uname }
}

export async function renameUserAccount(
  rawOldUsername: string,
  rawNewUsername: string
): Promise<
  | { ok: true; username: string; displayName: string; unchanged?: boolean }
  | { ok: false; status: number; error: string }
> {
  const oldU = normalizeUsername(rawOldUsername)
  const newU = normalizeUsername(rawNewUsername)
  if (!oldU || oldU.length < 2) {
    return { ok: false, status: 400, error: 'Invalid current account.' }
  }
  if (!newU || newU.length < 2 || newU.length > MAX_SIGNUP_USERNAME_LENGTH) {
    return {
      ok: false,
      status: 400,
      error: `Username must be 2–${MAX_SIGNUP_USERNAME_LENGTH} characters (letters, numbers, underscores).`,
    }
  }
  if (isReservedUsername(newU)) {
    return { ok: false, status: 400, error: 'This username is reserved. Please pick another one.' }
  }

  const existing = await readStoredUser(oldU)
  if (!existing || existing.disabled) {
    return { ok: false, status: 404, error: 'Account not found.' }
  }
  if (newU === oldU) {
    return { ok: true, username: oldU, displayName: existing.displayName, unchanged: true }
  }

  const conflict = await readStoredUser(newU)
  if (conflict) {
    return { ok: false, status: 409, error: `@${newU} is already taken. Try a different username.` }
  }

  const migratedUser: StoredUser = {
    ...existing,
    username: newU,
  }

  if (isRedisConfigured()) {
    const newKey = `${USER_KEY_PREFIX}${newU}`
    const oldKey = `${USER_KEY_PREFIX}${oldU}`
    // Atomic NX create prevents race collisions between two concurrent renames
    const nxRes = await redisCommandResult<string>(['SET', newKey, JSON.stringify(migratedUser), 'NX'])
    if (!nxRes.ok || nxRes.result !== 'OK') {
      return { ok: false, status: 409, error: `@${newU} is already taken. Try a different username.` }
    }

    const oldDevHash = hmacIdentifier('usr', oldU)
    const newDevHash = hmacIdentifier('usr', newU)
    const month = utcMonthKey()
    const score = String(Date.parse(existing.createdAt) || Date.now())

    // Migrate index, email claim, profile, roadmaps, credits, and quotas (preserving remaining TTLs!)
    const migrateKeys: Array<[string, string]> = [
      [`aihunt:cv:m:${month}:dev:${oldDevHash}`, `aihunt:cv:m:${month}:dev:${newDevHash}`],
      [cvBonusQuotaKey(oldDevHash), cvBonusQuotaKey(newDevHash)],
      [cvPromoBonusQuotaKey(oldDevHash), cvPromoBonusQuotaKey(newDevHash)],
      [portfolioCreditKey(oldU), portfolioCreditKey(newU)],
      [promoPortfolioCreditKey(oldU), promoPortfolioCreditKey(newU)],
      [`aihunt:portfolios:${oldDevHash}`, `aihunt:portfolios:${newDevHash}`],
      [`aihunt:user:profile:v1:${oldU}`, `aihunt:user:profile:v1:${newU}`],
      [`aihunt:roadmaps:v1:${oldU}`, `aihunt:roadmaps:v1:${newU}`],
      [`aihunt:email:user:v1:${month}:${oldU}`, `aihunt:email:user:v1:${month}:${newU}`],
    ]
    const readCmds: string[][] = []
    for (const [src] of migrateKeys) {
      readCmds.push(['GET', src], ['PTTL', src])
    }
    const readRes = await redisPipeline(readCmds)
    const writeCmds: string[][] = [
      ['ZREM', USERS_INDEX_KEY, oldU],
      ['ZADD', USERS_INDEX_KEY, score, newU],
      ['DEL', oldKey],
      ['DEL', `${AUTH_VERIFY_PREFIX}${oldU}`],
      ['DEL', `${AUTH_RESET_PREFIX}${oldU}`],
    ]
    let migratedRoadmaps = false
    for (let i = 0; i < migrateKeys.length; i++) {
      const v = readRes[i * 2]?.result
      const pttl = Number(readRes[i * 2 + 1]?.result ?? -1)
      if (typeof v === 'string') {
        const dest = migrateKeys[i]![1]
        if (Number.isFinite(pttl) && pttl > 0) {
          writeCmds.push(['SET', dest, v, 'PX', String(pttl)])
        } else {
          writeCmds.push(['SET', dest, v])
        }
        writeCmds.push(['DEL', migrateKeys[i]![0]])
        if (dest === `aihunt:roadmaps:v1:${newU}`) migratedRoadmaps = true
      }
    }
    if (migratedRoadmaps) {
      writeCmds.push(['SREM', 'aihunt:roadmaps:owners:v1', oldU])
      writeCmds.push(['SADD', 'aihunt:roadmaps:owners:v1', newU])
    }
    const email = resolveStoredUserEmail(existing)
    if (email) {
      writeCmds.push(['SET', `aihunt:email:${email.toLowerCase()}`, newU])
    }
    await redisPipeline(writeCmds).catch(() => null)
  } else {
    memUsers.set(newU, migratedUser)
    memUsers.delete(oldU)
    memVerifyCodes.delete(oldU)
    memResetCodes.delete(oldU)
    for (const [dHash, boundUser] of memDeviceAccounts.entries()) {
      if (boundUser === oldU) memDeviceAccounts.set(dHash, newU)
    }
    const email = resolveStoredUserEmail(existing)
    if (email) {
      memEmails.set(email.toLowerCase(), newU)
    }
  }

  await Promise.allSettled([
    migrateUserChatHistory(oldU, newU),
    migrateUserMentoringIdentity(oldU, newU),
  ])

  // Invalidate any stale cookies carrying the old username and ensure the new handle is active
  await revokeUserSessions(oldU)
  await unrevokeUserSessions(newU)

  return { ok: true, username: newU, displayName: migratedUser.displayName }
}

export function __resetMemUsersForTests() {
  memUsers.clear()
  memEmails.clear()
  memDeviceAccounts.clear()
  memVerifyCodes.clear()
  memResetCodes.clear()
  memAdminRecoveryUsed = false
}
