import type { KitInput, KitResult } from '../types'
import {
  base64ToBytes,
  bytesToBase64,
  bytesToHex,
  fileResult,
  hash,
  inputText,
  num,
  opt,
  randomInt,
  requireFile,
  textResult,
  utf8,
} from '../common'
import { base32Decode, runDeveloper } from './developer'

const dictionary =
  'acorn amber anchor apple apricot arrow atlas autumn avocado bamboo banana barrel basket beach beacon bear beaver berry bicycle bird blossom boat book bottle branch bridge brook bubble bucket butterfly cabin cactus camel candle canyon captain carrot castle cedar celery cherry circle cloud clover coconut comet coral cotton crane creek cricket crown crystal daisy dancer dawn deer desert dolphin dragon dream eagle earth echo emerald falcon feather fern field fig firefly flame flower forest fountain fox frost galaxy garden garlic gazelle ginger glacier globe goat gold goose grape grass green grove guitar harbor hawk hazel hedgehog hill honey horizon horse ice island ivory jacket jasmine jelly jewel juniper kettle kiwi koala ladder lake lantern lark leaf lemon leopard lily lime lion lotus maple marble meadow melon meteor mint mirror moon morning moss mountain mouse mushroom nectar needle nest night north oak ocean olive onion orange orchid otter owl panda paper parrot peach pearl pebble pelican pepper petal piano pine planet plum pocket pond poppy potato prism pumpkin rabbit rain raven reef ribbon river robin rocket rose ruby sage sail salmon sand sapphire scarf seed shadow shell shore silver sky snow sparrow spice spring spruce square star stone storm strawberry stream summer summit sunflower sunset swan sweet table tea temple thistle thunder tiger tomato torch tower trail tree tulip turtle valley velvet violet walnut water wave whale wheat willow wind winter wolf wood yellow zebra zenith'.split(
    ' ',
  )
const MAGIC = 'AIHUBKIT1\n'
async function aesKey(password: string, salt: Uint8Array, usage: KeyUsage[]) {
  if (password.length < 8) throw new Error('Use a password of at least 8 characters.')
  const key = await crypto.subtle.importKey('raw', utf8(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' },
    key,
    { name: 'AES-GCM', length: 256 },
    false,
    usage,
  )
}
async function encrypt(data: Uint8Array, password: string, name?: string): Promise<Uint8Array> {
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12))
  const header = utf8(
    MAGIC +
      JSON.stringify({
        salt: bytesToBase64(salt),
        iv: bytesToBase64(iv),
        name,
        iterations: 310000,
        cipher: 'AES-256-GCM',
      }) +
      '\n',
  )
  const key = await aesKey(password, salt, ['encrypt'])
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: header }, key, data),
  )
  const out = new Uint8Array(header.length + encrypted.length)
  out.set(header)
  out.set(encrypted, header.length)
  return out
}
async function decrypt(
  data: Uint8Array,
  password: string,
): Promise<{ data: Uint8Array; name?: string }> {
  const start = utf8(MAGIC).length
  if (new TextDecoder().decode(data.subarray(0, start)) !== MAGIC)
    throw new Error('Choose a file or value encrypted by AIHubTools Kits.')
  const end = data.indexOf(10, start)
  if (end < 0 || end > 8192) throw new Error('Invalid encrypted header.')
  const meta = JSON.parse(new TextDecoder().decode(data.subarray(start, end)))
  const salt = base64ToBytes(meta.salt),
    iv = base64ToBytes(meta.iv)
  if (salt.length !== 16 || iv.length !== 12 || meta.iterations !== 310000)
    throw new Error('Unsupported encryption format.')
  const key = await aesKey(password, salt, ['decrypt'])
  try {
    return {
      data: new Uint8Array(
        await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv, additionalData: data.subarray(0, end + 1) },
          key,
          data.subarray(end + 1),
        ),
      ),
      name: meta.name,
    }
  } catch {
    throw new Error('The password is incorrect or the encrypted data has changed.')
  }
}
const pem = (bytes: ArrayBuffer, label: string) =>
  `-----BEGIN ${label}-----\n${bytesToBase64(new Uint8Array(bytes))
    .match(/.{1,64}/g)
    ?.join('\n')}\n-----END ${label}-----\n`
function sshPublic(jwk: JsonWebKey): string {
  const segment = (bytes: Uint8Array) => {
    const out = new Uint8Array(bytes.length + 4)
    new DataView(out.buffer).setUint32(0, bytes.length)
    out.set(bytes, 4)
    return out
  }
  const integer = (value: string) => {
    const bytes = base64ToBytes(value)
    if (bytes[0]! & 128) {
      const signed = new Uint8Array(bytes.length + 1)
      signed.set(bytes, 1)
      return signed
    }
    return bytes
  }
  const pieces = [segment(utf8('ssh-rsa')), segment(integer(jwk.e!)), segment(integer(jwk.n!))]
  const result = new Uint8Array(pieces.reduce((n, p) => n + p.length, 0))
  let at = 0
  pieces.forEach((p) => {
    result.set(p, at)
    at += p.length
  })
  return 'ssh-rsa ' + bytesToBase64(result) + ' aihubtools-kit'
}
export const SECURITY_SLUGS =
  'text-redactor encrypt-text decrypt-text file-hash encrypt-file decrypt-file password-generator passphrase-generator random-string secret-generator jwt-inspect random-hex random-base64 pin-generator totp-generator key-pair-generator ssh-key-generator rsa-key-generator'.split(
    ' ',
  )
export async function runSecurity(slug: string, input: KitInput): Promise<KitResult> {
  const password = opt(input, 'password')
  if (slug === 'file-hash')
    return textResult(
      await hash(await requireFile(input).arrayBuffer(), opt(input, 'algorithm', 'SHA-256')),
    )
  if (slug === 'encrypt-text')
    return textResult(bytesToBase64(await encrypt(utf8(input.text), password)))
  if (slug === 'decrypt-text')
    return textResult(
      new TextDecoder().decode((await decrypt(base64ToBytes(input.text.trim()), password)).data),
    )
  if (slug === 'encrypt-file') {
    const file = requireFile(input)
    return fileResult(
      file.name + '.aihenc',
      await encrypt(new Uint8Array(await file.arrayBuffer()), password, file.name),
      'application/octet-stream',
    )
  }
  if (slug === 'decrypt-file') {
    const decoded = await decrypt(new Uint8Array(await requireFile(input).arrayBuffer()), password)
    return fileResult(
      (decoded.name || 'decrypted-file').replace(/[\\/]/g, '_'),
      decoded.data,
      'application/octet-stream',
    )
  }
  if (slug === 'jwt-inspect') return runDeveloper('jwt-decoder', input)
  if (slug === 'text-redactor')
    return textResult(
      (await inputText(input))
        .replace(/[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}/g, '[EMAIL]')
        .replace(/\+?\d[\d ()-]{7,}\d/g, '[NUMBER]')
        .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[IP]'),
    )
  if (slug === 'totp-generator') {
    const key = await crypto.subtle.importKey(
      'raw',
      base32Decode(input.text),
      { name: 'HMAC', hash: 'SHA-1' },
      false,
      ['sign'],
    )
    const period = Math.max(15, num(input, 'period', 30)),
      digits = num(input, 'digits', 6)
    if (![6, 7, 8].includes(digits)) throw new Error('Use 6, 7 or 8 TOTP digits.')
    const counter = new Uint8Array(8)
    new DataView(counter.buffer).setBigUint64(0, BigInt(Math.floor(Date.now() / 1000 / period)))
    const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, counter)),
      offset = bytes[bytes.length - 1]! & 15
    const code =
      ((bytes[offset]! & 127) * 2 ** 24 +
        bytes[offset + 1]! * 2 ** 16 +
        bytes[offset + 2]! * 256 +
        bytes[offset + 3]!) %
      10 ** digits
    return textResult({
      code: String(code).padStart(digits, '0'),
      validForSeconds: Math.ceil(period - ((Date.now() / 1000) % period)),
    })
  }
  if (
    slug === 'key-pair-generator' ||
    slug === 'rsa-key-generator' ||
    slug === 'ssh-key-generator'
  ) {
    const rsa = slug !== 'key-pair-generator'
    const pair = (await crypto.subtle.generateKey(
      rsa
        ? {
            name: 'RSASSA-PKCS1-v1_5',
            modulusLength: 3072,
            publicExponent: new Uint8Array([1, 0, 1]),
            hash: 'SHA-256',
          }
        : { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify'],
    )) as CryptoKeyPair
    const privateKey = pem(await crypto.subtle.exportKey('pkcs8', pair.privateKey), 'PRIVATE KEY')
    const publicKey =
      slug === 'ssh-key-generator'
        ? sshPublic(await crypto.subtle.exportKey('jwk', pair.publicKey))
        : pem(await crypto.subtle.exportKey('spki', pair.publicKey), 'PUBLIC KEY')
    return {
      text: publicKey + '\n' + privateKey,
      files: [
        {
          name: 'private-key.pem',
          blob: new Blob([privateKey], { type: 'application/x-pem-file' }),
        },
        {
          name: slug === 'ssh-key-generator' ? 'public-key.pub' : 'public-key.pem',
          blob: new Blob([publicKey], { type: 'text/plain' }),
        },
      ],
    }
  }
  const length = Math.min(4096, Math.max(1, Math.floor(num(input, 'length', 24)))),
    count = Math.min(100, Math.max(1, Math.floor(num(input, 'count', 1))))
  if (slug === 'passphrase-generator') {
    const wordCount = Math.min(24, Math.max(4, length))
    return textResult({
      passphrases: Array.from({ length: count }, () =>
        Array.from({ length: wordCount }, () => dictionary[randomInt(dictionary.length)]).join('-'),
      ),
      entropyBits: +(wordCount * Math.log2(dictionary.length)).toFixed(1),
    })
  }
  if (slug === 'random-hex' || slug === 'secret-generator' || slug === 'random-base64')
    return textResult(
      Array.from({ length: count }, () => {
        const bytes = crypto.getRandomValues(
          new Uint8Array(slug === 'secret-generator' ? 32 : length),
        )
        return slug === 'random-base64' ? bytesToBase64(bytes) : bytesToHex(bytes)
      }).join('\n'),
    )
  if (slug === 'pin-generator' || slug === 'random-string' || slug === 'password-generator') {
    const groups =
      slug === 'pin-generator'
        ? ['0123456789']
        : [
            'abcdefghijklmnopqrstuvwxyz',
            ...(opt(input, 'uppercase') !== 'false' ? ['ABCDEFGHIJKLMNOPQRSTUVWXYZ'] : []),
            ...(opt(input, 'numbers') !== 'false' ? ['0123456789'] : []),
            ...(opt(input, 'symbols') !== 'false' ? ['!@#$%^&*()-_=+[]{}:,.?'] : []),
          ]
    if (length < groups.length)
      throw new Error(`Use at least ${groups.length} characters for the selected character groups.`)
    const alphabet = groups.join('')
    return textResult(
      Array.from({ length: count }, () => {
        const chars = [
          ...groups.map((g) => g[randomInt(g.length)]!),
          ...Array.from(
            { length: length - groups.length },
            () => alphabet[randomInt(alphabet.length)]!,
          ),
        ]
        for (let x = chars.length - 1; x > 0; x--) {
          const y = randomInt(x + 1)
          ;[chars[x], chars[y]] = [chars[y]!, chars[x]!]
        }
        return chars.join('')
      }).join('\n'),
    )
  }
  throw new Error(`Unknown security operation: ${slug}`)
}
