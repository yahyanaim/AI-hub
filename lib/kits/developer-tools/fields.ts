import type { Kit, KitField } from '../types'
const text = (
  key: string,
  label: string,
  value = '',
  type: KitField['type'] = 'text',
): KitField => ({ key, label, value, type })
const select = (key: string, label: string, choices: string[]): KitField => ({
  key,
  label,
  type: 'select',
  choices,
  value: choices[0]!,
})
const number = (
  key: string,
  label: string,
  value: number,
  min: number,
  max: number,
  step = 1,
): KitField => ({ key, label, value: String(value), type: 'number', min, max, step })
const check = (key: string, label: string, value = true) =>
  text(key, label, String(value), 'checkbox')
export function developerSecurityFields(
  kit: Pick<Kit, 'slug'>,
  options: Record<string, string> = {},
): KitField[] | undefined {
  const s = kit.slug
  if (s === 'code-to-image')
    return [
      select('language', 'Language', [
        'auto',
        'plaintext',
        'javascript',
        'typescript',
        'python',
        'json',
        'html',
        'css',
        'sql',
        'bash',
        'go',
        'php',
        'yaml',
        'markdown',
      ]),
      select('theme', 'Theme', ['midnight', 'light', 'ember']),
      select('font', 'Code font', ['monospace', 'courier', 'menlo']),
      number('fontSize', 'Font size', 16, 8, 40),
      number('padding', 'Padding', 32, 0, 128),
      number('lineHeight', 'Line height', 1.5, 1, 2, 0.1),
      number('radius', 'Corner radius', 18, 0, 64),
      check('lineNumbers', 'Line numbers', false),
      check('window', 'Window controls'),
      text('title', 'Window title', 'Code'),
      select('imageFormat', 'Image format', ['svg', 'png', 'jpeg', 'webp']),
    ]
  if (s === 'password-generator')
    return [
      number('length', 'Password length', 24, 4, 4096),
      number('count', 'Passwords', 1, 1, 100),
      check('uppercase', 'Uppercase letters'),
      check('numbers', 'Numbers'),
      check('symbols', 'Symbols'),
    ]
  if (s === 'random-string')
    return [
      number('length', 'Characters per string', 24, 1, 4096),
      number('count', 'Strings', 1, 1, 100),
      select('alphabetMode', 'Alphabet', ['groups', 'custom']),
      ...(options.alphabetMode === 'custom'
        ? [text('alphabet', 'Custom alphabet', '')]
        : [
            check('uppercase', 'Uppercase'),
            check('numbers', 'Numbers'),
            check('symbols', 'Symbols'),
          ]),
    ]
  if (['secret-generator', 'random-base64', 'random-hex'].includes(s))
    return [
      select(
        'encoding',
        'Encoding',
        s === 'random-base64' ? ['base64', 'base64url', 'hex'] : ['hex', 'base64', 'base64url'],
      ),
      number('length', 'Random bytes', s === 'secret-generator' ? 32 : 24, 1, 4096),
      number('count', 'Secrets', 1, 1, 100),
    ]
  if (s === 'totp-generator')
    return [
      select('algorithm', 'HMAC algorithm', ['SHA-1', 'SHA-256', 'SHA-512']),
      select('digits', 'Code digits', ['6', '7', '8']),
      number('period', 'Period in seconds', 30, 5, 300),
      text('issuer', 'Issuer'),
      text('account', 'Account label', 'Account'),
    ]
  if (['key-pair-generator', 'rsa-key-generator', 'ssh-key-generator'].includes(s)) {
    const kind =
      options.keyType ||
      (s === 'ssh-key-generator' ? 'Ed25519' : s === 'rsa-key-generator' ? 'RSA' : 'ECDSA')
    return [
      select(
        'keyType',
        'Key algorithm',
        s === 'rsa-key-generator'
          ? ['RSA']
          : s === 'ssh-key-generator'
            ? ['Ed25519', 'RSA']
            : ['ECDSA', 'Ed25519', 'RSA'],
      ),
      ...(kind === 'RSA'
        ? [select('rsaBits', 'RSA bits', ['3072', '2048', '4096'])]
        : kind === 'ECDSA'
          ? [select('curve', 'ECDSA curve', ['P-256', 'P-384', 'P-521'])]
          : []),
      select(
        'keyFormat',
        'Export format',
        kind === 'ECDSA'
          ? ['pem', 'jwk']
          : s === 'ssh-key-generator'
            ? ['ssh', 'pem', 'jwk']
            : ['pem', 'jwk', 'ssh'],
      ),
      text('comment', 'SSH comment', 'aihubtools-kit'),
    ]
  }
  if (s === 'jwt-generator')
    return [
      select('jwtAlgorithm', 'Signing algorithm', [
        'HS256',
        'HS384',
        'HS512',
        'RS256',
        'PS256',
        'ES256',
        'ES384',
        'ES512',
        'EdDSA',
      ]),
      ...(options.jwtAlgorithm && !options.jwtAlgorithm.startsWith('HS')
        ? [text('privateKey', 'Private key (PKCS8 PEM or JWK)', '', 'textarea')]
        : [text('secret', 'Signing secret', '', 'password')]),
    ]
  if (s === 'text-redactor')
    return [
      select('redactStyle', 'Redaction style', ['labels', 'blackout']),
      check('redactEmails', 'Email addresses'),
      check('redactPhones', 'Phone numbers'),
      check('redactCards', 'Credit cards (Luhn validated)'),
      check('redactNames', 'Specified names'),
      text('names', 'Names, one per line', '', 'textarea'),
      check('redactIps', 'IP addresses', false),
    ]
  if (s === 'xml-formatter')
    return [
      select('xmlMode', 'Operation', ['format', 'minify']),
      check('removeComments', 'Remove comments when minifying', false),
    ]
  if (s === 'cron-helper')
    return [
      text('timezone', 'Timezone', 'UTC'),
      text('currentDate', 'Preview after (ISO date; blank = now)'),
      number('count', 'Upcoming runs', 10, 1, 25),
    ]
  if (s === 'curl-converter')
    return [select('target', 'Convert to', ['fetch', 'axios', 'python', 'go', 'php'])]
  if (s === 'semver-calculator')
    return [
      select('semverMode', 'Operation', ['bump', 'compare', 'satisfies', 'parse']),
      ...(options.semverMode === 'compare'
        ? [text('otherVersion', 'Compare with', '1.0.0')]
        : options.semverMode === 'satisfies'
          ? [
              text('range', 'npm version range', '^1.0.0'),
              check('includePrerelease', 'Include prerelease versions', false),
            ]
          : [
              select('bump', 'Increment', [
                'patch',
                'minor',
                'major',
                'prerelease',
                'prepatch',
                'preminor',
                'premajor',
              ]),
              text('identifier', 'Prerelease identifier', 'beta'),
            ]),
    ]
  if (s === 'chmod-calculator')
    return [
      select('chmodMode', 'Operation', ['permissions', 'umask']),
      text('baseMode', 'Base octal mode for symbolic changes', '644'),
      text('umask', 'Umask', '022'),
      check('directory', 'Treat as directory (for X)', false),
    ]
  return undefined
}
export function updateDeveloperSecurityOption(
  current: Record<string, string>,
  key: string,
  value: string,
): Record<string,string> {
  const next={...current,[key]:value}
  if(key==='keyType'&&value==='ECDSA'&&current.keyFormat==='ssh')next.keyFormat='pem'
  return next
}
