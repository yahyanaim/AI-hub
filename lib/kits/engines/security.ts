import type { KitInput, KitResult } from '../types'
import {
  base64ToBytes,
  bytesToBase64,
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
import { runDeveloper } from './developer'
import {
  createKeyPair,
  parseTotp,
  randomCharacters,
  randomSecret,
  redactText,
  securityInteger,
  totpAt,
} from '../developer-tools/security'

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
  if (slug === 'text-redactor') return textResult(redactText(await inputText(input), input.options))
  if (slug === 'totp-generator') {
    const settings = parseTotp(input.text, input.options)
    return textResult({
      ...(await totpAt(settings)),
      issuer: settings.issuer,
      account: settings.account,
      algorithm: settings.algorithm,
      setupUri: settings.uri,
    })
  }
  if (
    slug === 'key-pair-generator' ||
    slug === 'rsa-key-generator' ||
    slug === 'ssh-key-generator'
  ) {
    return createKeyPair(input, slug)
  }
  const length = securityInteger(num(input, 'length', 24), 1, 4096, 'Length'),
    count = securityInteger(num(input, 'count', 1), 1, 100, 'Count')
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
    return textResult(randomSecret(input, slug))
  if (slug === 'pin-generator' || slug === 'random-string' || slug === 'password-generator') {
    if (
      slug === 'random-string' &&
      (opt(input, 'alphabetMode') === 'custom' || opt(input, 'alphabet').length)
    )
      return textResult(randomCharacters(opt(input, 'alphabet'), length, count).join('\n'))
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
    const generated = Array.from({ length: count }, () => {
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
    }).join('\n')
    return slug === 'password-generator'
      ? {
          text: generated,
          html: `<div style="padding:16px;font:14px system-ui"><strong>Estimated entropy: ${(length * Math.log2(new Set(alphabet).size)).toFixed(1)} bits</strong><p>Based on length and the selected alphabet. Requiring every selected character group makes this an upper-bound estimate.</p></div>`,
        }
      : textResult(generated)
  }
  throw new Error(`Unknown security operation: ${slug}`)
}
