import type { KitInput, KitResult } from '../types'
import {
  base64ToBytes,
  base64url,
  bytesToBase64,
  bytesToHex,
  num,
  opt,
  randomInt,
  utf8,
} from '../common'

export function securityInteger(value: number, low: number, high: number, label: string) {
  if (!Number.isSafeInteger(value) || value < low || value > high)
    throw new Error(`${label} must be a whole number from ${low} to ${high}.`)
  return value
}
export function randomCharacters(alphabet: string, length: number, count: number): string[] {
  const chars = [...new Set(Array.from(alphabet))]
  if (!chars.length || chars.length > 1024)
    throw new Error('Use an alphabet with 1–1,024 unique characters.')
  securityInteger(length, 1, 4096, 'Length')
  securityInteger(count, 1, 100, 'Count')
  return Array.from({ length: count }, () =>
    Array.from({ length }, () => chars[randomInt(chars.length)]!).join(''),
  )
}
export function randomSecret(input: KitInput, slug: string): string {
  const bytes = securityInteger(
    num(input, 'length', slug === 'secret-generator' ? 32 : 24),
    1,
    4096,
    'Byte length',
  )
  const count = securityInteger(num(input, 'count', 1), 1, 100, 'Count')
  const encoding = opt(input, 'encoding', slug === 'random-base64' ? 'base64' : 'hex')
  if (!['hex', 'base64', 'base64url'].includes(encoding))
    throw new Error('Choose hex, base64 or base64url.')
  return Array.from({ length: count }, () => {
    const value = crypto.getRandomValues(new Uint8Array(bytes))
    return encoding === 'hex'
      ? bytesToHex(value)
      : encoding === 'base64url'
        ? base64url(value)
        : bytesToBase64(value)
  }).join('\n')
}

export function base32Secret(value: string): Uint8Array {
  const normalized = value.replace(/[\s-]/g, '').replace(/=+$/, '').toUpperCase()
  if (!normalized || !/^[A-Z2-7]+$/.test(normalized))
    throw new Error('Enter a valid Base32 authenticator secret.')
  let bits = 0,
    buffer = 0
  const output: number[] = []
  for (const character of normalized) {
    buffer = (buffer << 5) | 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(character)
    bits += 5
    if (bits >= 8) {
      bits -= 8
      output.push((buffer >>> bits) & 255)
    }
  }
  if (![0, 2, 4, 5, 7].includes(normalized.length % 8) || (bits && buffer & ((1 << bits) - 1)))
    throw new Error('The Base32 secret has invalid trailing bits.')
  if (!output.length || output.length > 4096)
    throw new Error('Use a Base32 secret containing 1–4,096 bytes.')
  return new Uint8Array(output)
}
export type TotpSettings = {
  secret: string
  algorithm: 'SHA-1' | 'SHA-256' | 'SHA-512'
  digits: number
  period: number
  issuer: string
  account: string
  uri: string
}
export function parseTotp(value: string, options: Record<string, string> = {}): TotpSettings {
  let secret = value.trim(),
    issuer = options.issuer || '',
    account = options.account || 'Account'
  let algorithm = options.algorithm || 'SHA-1',
    digits = Number(options.digits || 6),
    period = Number(options.period || 30)
  if (/^otpauth:/i.test(secret)) {
    const url = new URL(secret)
    if (url.protocol !== 'otpauth:' || url.hostname !== 'totp')
      throw new Error('Use an otpauth://totp link, not an HOTP link.')
    const label = decodeURIComponent(url.pathname.replace(/^\//, ''))
    const colon = label.indexOf(':')
    issuer = url.searchParams.get('issuer') || (colon >= 0 ? label.slice(0, colon) : '')
    account = colon >= 0 ? label.slice(colon + 1) : label || 'Account'
    secret = url.searchParams.get('secret') || ''
    algorithm = url.searchParams.get('algorithm') || 'SHA1'
    digits = Number(url.searchParams.get('digits') || 6)
    period = Number(url.searchParams.get('period') || 30)
  }
  secret = secret.replace(/[\s-]/g, '').replace(/=+$/, '').toUpperCase()
  base32Secret(secret)
  algorithm = algorithm.toUpperCase().replace(/^SHA-?/, 'SHA-')
  if (!['SHA-1', 'SHA-256', 'SHA-512'].includes(algorithm))
    throw new Error('Choose SHA-1, SHA-256 or SHA-512.')
  if (![6, 7, 8].includes(digits)) throw new Error('Use 6, 7 or 8 TOTP digits.')
  securityInteger(period, 5, 300, 'TOTP period')
  const uri = new URL(
    'otpauth://totp/' + encodeURIComponent(issuer ? issuer + ':' + account : account),
  )
  uri.searchParams.set('secret', secret)
  if (issuer) uri.searchParams.set('issuer', issuer)
  uri.searchParams.set('algorithm', algorithm.replace('-', ''))
  uri.searchParams.set('digits', String(digits))
  uri.searchParams.set('period', String(period))
  return {
    secret,
    algorithm: algorithm as TotpSettings['algorithm'],
    digits,
    period,
    issuer,
    account,
    uri: uri.href,
  }
}
/** RFC6238, including the SHA256/SHA512 variants and 64-bit time counter. */
export async function totpAt(settings: TotpSettings, now = Date.now()) {
  if (!Number.isFinite(now) || now < 0) throw new Error('Use a non-negative timestamp.')
  const key = await crypto.subtle.importKey(
    'raw',
    base32Secret(settings.secret),
    { name: 'HMAC', hash: settings.algorithm },
    false,
    ['sign'],
  )
  const counter = new Uint8Array(8)
  new DataView(counter.buffer).setBigUint64(0, BigInt(Math.floor(now / 1000 / settings.period)))
  const signed = new Uint8Array(await crypto.subtle.sign('HMAC', key, counter)),
    offset = signed[signed.length - 1]! & 15
  const binary =
    ((signed[offset]! & 127) * 16777216 +
      signed[offset + 1]! * 65536 +
      signed[offset + 2]! * 256 +
      signed[offset + 3]!) %
    10 ** settings.digits
  return {
    code: String(binary).padStart(settings.digits, '0'),
    validForSeconds: Math.ceil(settings.period - ((now / 1000) % settings.period)),
    period: settings.period,
  }
}

const concat = (...pieces: Uint8Array[]) => {
  const output = new Uint8Array(pieces.reduce((sum, piece) => sum + piece.length, 0))
  let offset = 0
  for (const piece of pieces) {
    output.set(piece, offset)
    offset += piece.length
  }
  return output
}
function uint32(value: number) {
  const bytes = new Uint8Array(4)
  new DataView(bytes.buffer).setUint32(0, value)
  return bytes
}
const segment = (value: Uint8Array | string) => {
  const bytes = typeof value === 'string' ? utf8(value) : value
  return concat(uint32(bytes.length), bytes)
}
const mpint = (value: string | undefined) => {
  if (!value) throw new Error('The key provider did not export all required RSA parameters.')
  let bytes = base64ToBytes(value)
  while (bytes.length > 1 && bytes[0] === 0) bytes = bytes.subarray(1)
  return segment(bytes[0]! & 128 ? concat(new Uint8Array([0]), bytes) : bytes)
}
export const pemKey = (bytes: ArrayBuffer | Uint8Array, label: string) =>
  `-----BEGIN ${label}-----\n${bytesToBase64(
    bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes),
  )
    .match(/.{1,64}/g)
    ?.join('\n')}\n-----END ${label}-----\n`
export function sshKeyFiles(
  publicJwk: JsonWebKey,
  privateJwk: JsonWebKey,
  comment = 'aihubtools-kit',
) {
  if (/[\r\n\0]/.test(comment)) throw new Error('Use a one-line SSH key comment.')
  const ed = publicJwk.kty === 'OKP' && publicJwk.crv === 'Ed25519'
  if (!ed && publicJwk.kty !== 'RSA')
    throw new Error('SSH export currently supports RSA and Ed25519.')
  const kind = ed ? 'ssh-ed25519' : 'ssh-rsa'
  const publicBlob = ed
    ? concat(segment(kind), segment(base64ToBytes(publicJwk.x!)))
    : concat(segment(kind), mpint(publicJwk.e), mpint(publicJwk.n))
  const check = crypto.getRandomValues(new Uint8Array(4))
  const privateBlob = ed
    ? concat(
        check,
        check,
        segment(kind),
        segment(base64ToBytes(publicJwk.x!)),
        segment(concat(base64ToBytes(privateJwk.d!), base64ToBytes(publicJwk.x!))),
        segment(comment),
      )
    : concat(
        check,
        check,
        segment(kind),
        mpint(privateJwk.n),
        mpint(privateJwk.e),
        mpint(privateJwk.d),
        mpint(privateJwk.qi),
        mpint(privateJwk.p),
        mpint(privateJwk.q),
        segment(comment),
      )
  const padding = 8 - (privateBlob.length % 8)
  const blob = concat(
    utf8('openssh-key-v1\0'),
    segment('none'),
    segment('none'),
    segment(''),
    uint32(1),
    segment(publicBlob),
    segment(
      concat(
        privateBlob,
        Uint8Array.from({ length: padding }, (_, n) => n + 1),
      ),
    ),
  )
  return {
    publicKey: `${kind} ${bytesToBase64(publicBlob)} ${comment}\n`,
    privateKey: pemKey(blob, 'OPENSSH PRIVATE KEY'),
    filename: ed ? 'id_ed25519' : 'id_rsa',
  }
}
export async function createKeyPair(input: KitInput, slug: string): Promise<KitResult> {
  const algorithm = opt(
    input,
    'keyType',
    slug === 'key-pair-generator' ? 'ECDSA' : slug === 'ssh-key-generator' ? 'Ed25519' : 'RSA',
  )
  if (!['RSA', 'ECDSA', 'Ed25519'].includes(algorithm))
    throw new Error('Choose RSA, ECDSA or Ed25519.')
  if (slug === 'ssh-key-generator' && algorithm === 'ECDSA')
    throw new Error('Choose RSA or Ed25519 for OpenSSH export.')
  const bits = Number(opt(input, 'rsaBits', '3072')),
    curve = opt(input, 'curve', 'P-256')
  if (algorithm === 'RSA' && ![2048, 3072, 4096].includes(bits))
    throw new Error('Choose 2,048, 3,072 or 4,096 RSA bits.')
  if (algorithm === 'ECDSA' && !['P-256', 'P-384', 'P-521'].includes(curve))
    throw new Error('Choose P-256, P-384 or P-521.')
  let pair: CryptoKeyPair
  try {
    if (algorithm === 'RSA')
      pair = (await crypto.subtle.generateKey(
        {
          name: 'RSASSA-PKCS1-v1_5',
          modulusLength: bits,
          publicExponent: new Uint8Array([1, 0, 1]),
          hash: 'SHA-256',
        },
        true,
        ['sign', 'verify'],
      )) as CryptoKeyPair
    else if (algorithm === 'ECDSA')
      pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: curve }, true, [
        'sign',
        'verify',
      ])) as CryptoKeyPair
    else
      pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
        'sign',
        'verify',
      ])) as CryptoKeyPair
  } catch {
    throw new Error(
      `${algorithm} key generation is unavailable in this browser. Use a browser with the required Web Crypto support.`,
    )
  }
  const publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey),
    privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
  const format = opt(input, 'keyFormat', slug === 'ssh-key-generator' ? 'ssh' : 'pem')
  let publicKey: string, privateKey: string, publicName: string, privateName: string
  if (format === 'ssh') {
    const ssh = sshKeyFiles(publicJwk, privateJwk, opt(input, 'comment', 'aihubtools-kit'))
    publicKey = ssh.publicKey
    privateKey = ssh.privateKey
    publicName = ssh.filename + '.pub'
    privateName = ssh.filename
  } else if (format === 'jwk') {
    publicKey = JSON.stringify(publicJwk, null, 2)
    privateKey = JSON.stringify(privateJwk, null, 2)
    publicName = 'public-key.jwk'
    privateName = 'private-key.jwk'
  } else if (format === 'pem') {
    publicKey = pemKey(await crypto.subtle.exportKey('spki', pair.publicKey), 'PUBLIC KEY')
    privateKey = pemKey(await crypto.subtle.exportKey('pkcs8', pair.privateKey), 'PRIVATE KEY')
    publicName = 'public-key.pem'
    privateName = 'private-key.pem'
  } else throw new Error('Choose PEM, JWK or SSH export.')
  return {
    text: publicKey + '\n' + privateKey,
    files: [
      { name: privateName, blob: new Blob([privateKey], { type: 'text/plain' }) },
      { name: publicName, blob: new Blob([publicKey], { type: 'text/plain' }) },
    ],
  }
}
export async function signJwt(input: KitInput): Promise<string> {
  const { SignJWT, importPKCS8, importJWK } = await import('jose')
  const payload: unknown = JSON.parse(input.text)
  if (!payload || typeof payload !== 'object' || Array.isArray(payload))
    throw new Error('JWT payload must be a JSON object.')
  const algorithm = opt(input, 'jwtAlgorithm', 'HS256')
  if (
    !['HS256', 'HS384', 'HS512', 'RS256', 'PS256', 'ES256', 'ES384', 'ES512', 'EdDSA'].includes(
      algorithm,
    )
  )
    throw new Error('Choose a supported JWT signing algorithm.')
  const raw = opt(input, algorithm.startsWith('HS') ? 'secret' : 'privateKey')
  const value = algorithm.startsWith('HS') ? raw : raw.trim()
  if (!value)
    throw new Error(
      algorithm.startsWith('HS') ? 'Enter the signing secret.' : 'Enter a private PEM or JWK key.',
    )
  let key: CryptoKey | Uint8Array
  if (algorithm.startsWith('HS')) key = utf8(value)
  else if (value.startsWith('{')) key = (await importJWK(JSON.parse(value), algorithm)) as CryptoKey
  else key = await importPKCS8(value, algorithm)
  return new SignJWT(payload as Record<string, unknown>)
    .setProtectedHeader({ alg: algorithm, typ: 'JWT' })
    .sign(key)
}

function luhn(value: string): boolean {
  const digits = value.replace(/\D/g, '')
  if (digits.length < 13 || digits.length > 19) return false
  let sum = 0,
    double = false
  for (let n = digits.length - 1; n >= 0; n--) {
    let d = Number(digits[n])
    if (double) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
    double = !double
  }
  return sum % 10 === 0
}
export function redactText(text: string, options: Record<string, string>) {
  const blackout = options.redactStyle === 'blackout'
  const mask = (value: string, type: string) =>
    blackout ? value.replace(/[^\s]/gu, '█') : `[${type}]`
  let result = text
  if (options.redactCards !== 'false')
    result = result.replace(/\b(?:\d[ -]?){12,18}\d\b/g, (value) =>
      luhn(value) ? mask(value, 'CARD') : value,
    )
  if (options.redactEmails !== 'false')
    result = result.replace(/[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}/g, (value) => mask(value, 'EMAIL'))
  if (options.redactIps === 'true')
    result = result.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, (value) =>
      value.split('.').every((n) => Number(n) <= 255) ? mask(value, 'IP') : value,
    )
  if (options.redactPhones !== 'false')
    result = result.replace(/(?<!\w)\+?\d[\d ()-]{6,}\d(?!\w)/g, (value) => mask(value, 'PHONE'))
  if (options.redactNames !== 'false') {
    const names = (options.names || '')
      .split(/[\n,]+/)
      .map((name) => name.trim())
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)
    for (const name of names)
      result = result.replace(
        new RegExp(
          `(?<![\\p{L}\\p{N}_])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`,
          'giu',
        ),
        (value) => mask(value, 'NAME'),
      )
  }
  return result
}
