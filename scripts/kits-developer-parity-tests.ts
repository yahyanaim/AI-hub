import assert from 'node:assert/strict'
import { createPublicKey } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { jwtVerify, importJWK, importSPKI } from 'jose'
import { XMLParser } from 'fast-xml-parser'
import { base32Encode, runDeveloper } from '../lib/kits/engines/developer'
import { runSecurity } from '../lib/kits/engines/security'
import { developerSecurityFields } from '../lib/kits/developer-tools/fields'
import {
  parseTotp,
  totpAt,
  base32Secret,
  createKeyPair,
  sshKeyFiles,
  redactText,
} from '../lib/kits/developer-tools/security'
import {
  chmodResult,
  unixMode,
  unixSymbolic,
  cronResult,
  semverResult,
  compactXml,
} from '../lib/kits/developer-tools/utilities'
import { parseCurl, convertCurl, shellWords } from '../lib/kits/developer-tools/curl'
import { codeToImage } from '../lib/kits/developer-tools/code-image'
import type { KitInput, KitResult } from '../lib/kits/types'

let checks = 0
async function check(label: string, test: () => unknown) {
  await test()
  checks++
  console.log(`ok    ${label}`)
}
const input = (slug: string, text = '', options: Record<string, string> = {}): KitInput => ({
  text,
  secondary: '',
  files: [],
  options: {
    ...Object.fromEntries(
      (developerSecurityFields({ slug }, options) || []).map((field) => [field.key, field.value]),
    ),
    ...options,
  },
})
const fileText = async (result: KitResult, name: string) => {
  const file = result.files?.find((file) => file.name === name)
  assert.ok(file, name)
  return file.blob.text()
}

async function main() {
  await check('authenticator parsing preserves account/issuer and validates setup options', () => {
    const parsed = parseTotp(
      'otpauth://totp/AIHubTools%3AAmina%40example.test?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=AIHubTools&algorithm=SHA256&digits=8&period=45',
    )
    assert.equal(parsed.issuer, 'AIHubTools')
    assert.equal(parsed.account, 'Amina@example.test')
    assert.equal(parsed.algorithm, 'SHA-256')
    assert.equal(parsed.period, 45)
    assert.equal(new URL(parsed.uri).searchParams.get('digits'), '8')
    assert.throws(() => parseTotp('otpauth://hotp/test?secret=GEZDGNBVGY3TQOJQ'), /not an HOTP/)
    assert.throws(() => parseTotp('invalid!'), /Base32/)
    assert.throws(() => parseTotp('GEZDGNBVGY3TQOJQ', { period: '0' }), /period/)
    assert.throws(() => base32Secret('A'), /trailing|bytes/)
    assert.throws(() => base32Secret('MZ'), /trailing/)
  })
  const vectors: [number, string, string, string][] = [
    [59, '94287082', '46119246', '90693936'],
    [1111111109, '07081804', '68084774', '25091201'],
    [1111111111, '14050471', '67062674', '99943326'],
    [1234567890, '89005924', '91819424', '93441116'],
    [2000000000, '69279037', '90698825', '38618901'],
    [20000000000, '65353130', '77737706', '47863826'],
  ]
  await check('TOTP matches every RFC6238 SHA1/SHA256/SHA512 time vector', async () => {
    const secrets = [
      '12345678901234567890',
      '12345678901234567890123456789012',
      '1234567890123456789012345678901234567890123456789012345678901234',
    ]
    for (const [time, ...expected] of vectors)
      for (const [index, algorithm] of ['SHA-1', 'SHA-256', 'SHA-512'].entries()) {
        const settings = parseTotp(base32Encode(new TextEncoder().encode(secrets[index]!)), {
          algorithm: algorithm!,
          digits: '8',
        })
        assert.equal(
          (await totpAt(settings, time * 1000)).code,
          expected[index],
          `${algorithm} at ${time}`,
        )
      }
  })
  await check('TOTP codes roll over at the exact period boundary', async () => {
    const settings = parseTotp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
    const before = await totpAt(settings, 29999),
      after = await totpAt(settings, 30000)
    assert.equal(before.validForSeconds, 1)
    assert.equal(after.validForSeconds, 30)
    assert.notEqual(before.code, after.code)
  })
  await check(
    'password generation retains raw passwords while reporting a qualified entropy estimate',
    async () => {
      const result = await runSecurity(
        'password-generator',
        input('password-generator', '', { length: '24', count: '4' }),
      )
      assert.equal(result.text!.split('\n').length, 4)
      for (const password of result.text!.split('\n')) {
        assert.equal(password.length, 24)
        assert.match(password, /[a-z]/)
        assert.match(password, /[A-Z]/)
        assert.match(password, /\d/)
        assert.match(password, /[^a-z\d]/i)
      }
      assert.match(result.html!, /entropy.*bits/)
      assert.match(result.html!, /upper-bound/)
    },
  )
  await check(
    'custom Unicode alphabets produce the requested code-point count and reject empty alphabets',
    async () => {
      const result = await runSecurity(
        'random-string',
        input('random-string', '', {
          alphabetMode: 'custom',
          alphabet: 'AB🙂🙂',
          length: '20',
          count: '3',
        }),
      )
      for (const value of result.text!.split('\n')) {
        assert.equal(Array.from(value).length, 20)
        assert.ok(Array.from(value).every((character) => ['A', 'B', '🙂'].includes(character)))
      }
      await assert.rejects(
        () =>
          runSecurity(
            'random-string',
            input('random-string', '', { alphabetMode: 'custom', alphabet: '' }),
          ),
        /alphabet/,
      )
    },
  )
  await check('all secret encodings preserve their requested random byte length', async () => {
    for (const slug of ['secret-generator', 'random-base64', 'random-hex'])
      for (const encoding of ['hex', 'base64', 'base64url']) {
        const result = await runSecurity(
          slug,
          input(slug, '', { encoding, length: '17', count: '2' }),
        )
        for (const line of result.text!.split('\n'))
          assert.equal(Buffer.from(line, encoding === 'hex' ? 'hex' : 'base64url').length, 17)
      }
  })
  await check(
    'redaction respects categories, Luhn checks, explicit Unicode names and blackout masks',
    () => {
      const text =
        'Amina مرحبا 4111 1111 1111 1111 4111 1111 1111 1112 test@example.test +212 612 345 678 192.168.1.1'
      const cards = redactText(text, {
        redactEmails: 'false',
        redactPhones: 'false',
        redactNames: 'false',
        redactIps: 'false',
      })
      assert.ok(cards.includes('[CARD]'))
      assert.ok(cards.includes('4111 1111 1111 1112'))
      assert.ok(cards.includes('test@example.test'))
      const masked = redactText('Amina مرحبا notAmina Amina2', {
        names: 'Amina\nمرحبا',
        redactStyle: 'blackout',
      })
      assert.equal(masked, '█████ █████ notAmina Amina2')
      assert.equal(
        redactText('1.2.3.4 999.2.3.4', { redactIps: 'true', redactPhones: 'false' }),
        '[IP] 999.2.3.4',
      )
    },
  )

  let rsaPem: KitResult
  await check('RSA PEM export honors a selectable modulus size', async () => {
    rsaPem = await createKeyPair(
      input('rsa-key-generator', '', { keyType: 'RSA', rsaBits: '2048', keyFormat: 'pem' }),
      'rsa-key-generator',
    )
    assert.equal(
      createPublicKey(await fileText(rsaPem, 'public-key.pem')).asymmetricKeyDetails?.modulusLength,
      2048,
    )
    const larger = await createKeyPair(
      input('rsa-key-generator', '', { keyType: 'RSA', rsaBits: '4096', keyFormat: 'pem' }),
      'rsa-key-generator',
    )
    assert.equal(
      createPublicKey(await fileText(larger, 'public-key.pem')).asymmetricKeyDetails?.modulusLength,
      4096,
    )
  })
  await check(
    'RSA signed JWTs verify with both RS256 and PS256 using actual PEM keys',
    async () => {
      for (const algorithm of ['RS256', 'PS256']) {
        const token = (
          await runDeveloper(
            'jwt-generator',
            input('jwt-generator', '{"sub":"test","role":"reader"}', {
              jwtAlgorithm: algorithm,
              privateKey: await fileText(rsaPem, 'private-key.pem'),
            }),
          )
        ).text!
        const verified = await jwtVerify(
          token,
          await importSPKI(await fileText(rsaPem, 'public-key.pem'), algorithm),
          { algorithms: [algorithm] },
        )
        assert.equal(verified.payload.sub, 'test')
        assert.equal(verified.protectedHeader.alg, algorithm)
      }
    },
  )
  await check(
    'ECDSA and Ed25519 JWK exports sign and verify their matching JWT algorithms',
    async () => {
      for (const [keyType, curve, algorithm] of [
        ['ECDSA', 'P-256', 'ES256'],
        ['ECDSA', 'P-384', 'ES384'],
        ['ECDSA', 'P-521', 'ES512'],
        ['Ed25519', '', 'EdDSA'],
      ]) {
        const pair = await createKeyPair(
          input('key-pair-generator', '', { keyType: keyType!, curve: curve!, keyFormat: 'jwk' }),
          'key-pair-generator',
        )
        const privateKey = await fileText(pair, 'private-key.jwk'),
          publicKey = JSON.parse(await fileText(pair, 'public-key.jwk'))
        const token = (
          await runDeveloper(
            'jwt-generator',
            input('jwt-generator', '{"sub":"typed-key"}', { jwtAlgorithm: algorithm!, privateKey }),
          )
        ).text!
        const verified = await jwtVerify(token, await importJWK(publicKey, algorithm), {
          algorithms: [algorithm!],
        })
        assert.equal(verified.payload.sub, 'typed-key')
      }
    },
  )
  await check(
    'HMAC JWTs retain whitespace in their secret and reject malformed payloads',
    async () => {
      const secret = '  a literal secret with spaces  '
      const token = (
        await runDeveloper(
          'jwt-generator',
          input('jwt-generator', '{"sub":"literal"}', { jwtAlgorithm: 'HS256', secret }),
        )
      ).text!
      assert.equal(
        (await jwtVerify(token, new TextEncoder().encode(secret))).payload.sub,
        'literal',
      )
      await assert.rejects(
        () => runDeveloper('jwt-generator', input('jwt-generator', '[]', { secret: 'secret' })),
        /JSON object/,
      )
    },
  )
  await check(
    'OpenSSH Ed25519 and RSA private files are accepted by the system ssh-keygen parser',
    async () => {
      const directory = mkdtempSync(path.join(tmpdir(), 'aihub-synthetic-ssh-'))
      try {
        for (const keyType of ['Ed25519', 'RSA']) {
          const pair = await createKeyPair(
            input('ssh-key-generator', '', { keyType, rsaBits: '2048', keyFormat: 'jwk' }),
            'ssh-key-generator',
          )
          const ssh = sshKeyFiles(
            JSON.parse(await fileText(pair, 'public-key.jwk')),
            JSON.parse(await fileText(pair, 'private-key.jwk')),
            'synthetic-test',
          )
          const filename = path.join(directory, ssh.filename)
          writeFileSync(filename, ssh.privateKey, { mode: 0o600 })
          const actual = execFileSync('ssh-keygen', ['-y', '-f', filename], { encoding: 'utf8' })
            .trim()
            .split(/\s+/)
            .slice(0, 2)
          assert.deepEqual(actual, ssh.publicKey.trim().split(/\s+/).slice(0, 2))
        }
      } finally {
        rmSync(directory, { recursive: true, force: true })
      }
    },
  )

  await check(
    'XML minification preserves mixed content, entities, CDATA and xml:space',
    async () => {
      const source =
        '<?xml version="1.0"?>\n<root>\n  <p>Hello <b>world</b> !</p>\n  <x title="a &amp; b">&lt;tag&gt;</x>\n  <data><![CDATA[a < b && c]]></data>\n  <pre xml:space="preserve">\n  keep  \n  </pre>\n</root>'
      const compact = await compactXml(source)
      const parser = new XMLParser({
        ignoreAttributes: false,
        trimValues: false,
        parseTagValue: false,
      })
      assert.match(compact, /<p>Hello <b>world<\/b> !<\/p>/)
      assert.match(compact, /<!\[CDATA\[a < b && c\]\]>/)
      assert.match(compact, /<pre xml:space="preserve">\n  keep  \n  <\/pre>/)
      assert.equal(parser.parse(compact).root.x['@_title'], 'a & b')
      assert.ok(!compact.includes('>\n  <p>'))
    },
  )
  await check(
    'XML comments are removed only when requested and invalid XML is rejected',
    async () => {
      assert.match(await compactXml('<a><!--keep--><b/></a>'), /<!--keep-->/)
      assert.ok(!(await compactXml('<a><!--keep--><b/></a>', true)).includes('keep'))
      await assert.rejects(
        () =>
          runDeveloper(
            'xml-formatter',
            input('xml-formatter', '<a><b></a>', { xmlMode: 'minify' }),
          ),
        /closing|tag/i,
      )
    },
  )
  await check('cron schedules honor names, ranges, steps and exact future boundaries', async () => {
    const result = await cronResult(
      '*/15 9-10 * JAN MON-FRI',
      input('cron-helper', '', {
        timezone: 'UTC',
        currentDate: '2026-01-02T09:00:00Z',
        count: '3',
      }),
    )
    assert.deepEqual(
      result.nextRuns.map((run) => run.iso),
      ['2026-01-02T09:15:00.000Z', '2026-01-02T09:30:00.000Z', '2026-01-02T09:45:00.000Z'],
    )
    assert.match(result.description, /every 15/)
    await assert.rejects(
      () => cronResult('61 * * * *', input('cron-helper')),
      /range|constraint|61/i,
    )
  })
  await check(
    'cron timezone scheduling keeps local 09:00 across the Paris DST transition',
    async () => {
      const result = await cronResult(
        '0 9 * * *',
        input('cron-helper', '', {
          timezone: 'Europe/Paris',
          currentDate: '2026-03-28T07:00:00Z',
          count: '3',
        }),
      )
      assert.deepEqual(
        result.nextRuns.map((run) => run.iso),
        ['2026-03-28T08:00:00.000Z', '2026-03-29T07:00:00.000Z', '2026-03-30T07:00:00.000Z'],
      )
    },
  )
  await check('cron macros and startup schedules have truthful next-run behavior', async () => {
    const result = await cronResult(
      '@midnight',
      input('cron-helper', '', {
        timezone: 'UTC',
        currentDate: '2026-01-01T12:00:00Z',
        count: '1',
      }),
    )
    assert.equal(result.nextRuns[0]!.iso, '2026-01-02T00:00:00.000Z')
    assert.deepEqual((await cronResult('@reboot', input('cron-helper'))).nextRuns, [])
  })
  await check(
    'semantic versions compare numeric prerelease identifiers and ignore build precedence',
    async () => {
      const compared = (await semverResult(
        '1.0.0-beta.10',
        input('semver-calculator', '', { semverMode: 'compare', otherVersion: '1.0.0-beta.2' }),
      )) as { comparison: number }
      assert.equal(compared.comparison, 1)
      assert.equal(
        (
          (await semverResult(
            '1.0.0+build.2',
            input('semver-calculator', '', {
              semverMode: 'compare',
              otherVersion: '1.0.0+build.1',
            }),
          )) as { comparison: number }
        ).comparison,
        0,
      )
      assert.equal(
        await semverResult('1.2.3', input('semver-calculator', '', { bump: 'minor' })),
        '1.3.0',
      )
      await assert.rejects(
        () => semverResult('1.0.0-01', input('semver-calculator')),
        /semantic version/,
      )
    },
  )
  await check(
    'npm ranges support caret, tilde, unions, hyphens, wildcards and prerelease rules',
    async () => {
      for (const [version, range, expected] of [
        ['1.5.0', '^1.2.0', true],
        ['2.0.0', '^1.2.0', false],
        ['1.2.9', '~1.2.0', true],
        ['1.3.0', '~1.2.0', false],
        ['2.2.0', '^1 || >=2 <3', true],
        ['1.9.9', '1.2 - 2.0', true],
        ['1.4.5', '1.x', true],
        ['1.3.0-beta.1', '^1.2.0', false],
      ] as const) {
        const result = (await semverResult(
          version,
          input('semver-calculator', '', { semverMode: 'satisfies', range }),
        )) as { satisfies: boolean }
        assert.equal(result.satisfies, expected, `${version} ${range}`)
      }
    },
  )
  await check(
    'chmod octal and full symbolic strings round-trip all permission and special bits',
    () => {
      for (let mode = 0; mode <= 0o7777; mode++)
        assert.equal(unixMode(unixSymbolic(mode)), mode, mode.toString(8))
      assert.equal(unixMode('u=rw,g=u,o=', 0o755), 0o660)
      assert.equal(unixMode('a+X', 0o644), 0o644)
      assert.equal(unixMode('a+X', 0o644, 0, true), 0o755)
      assert.equal(unixMode('+w', 0o444, 0o022), 0o644)
      assert.throws(() => unixMode('888'), /octal|symbolic/)
    },
  )
  await check('umask derives separate creation modes for files and directories', () => {
    const result = chmodResult(
      '',
      input('chmod-calculator', '', { chmodMode: 'umask', umask: '027' }),
    )
    assert.equal(result.newFileMode, '640')
    assert.equal(result.newDirectoryMode, '750')
  })
  const command = `curl -sSL 'https://example.test/api?q=1&x=2' -X POST -H 'X-Request: sample' -H 'Content-Type: application/json' --data-raw '{"message":"it is fine","symbol":"$value"}'`
  await check(
    'curl parsing preserves quoted URLs, methods, headers and literal request bodies',
    () => {
      const request = parseCurl(command)
      assert.equal(request.url, 'https://example.test/api?q=1&x=2')
      assert.equal(request.method, 'POST')
      assert.equal(request.followRedirects, true)
      assert.equal(request.headers['X-Request'], 'sample')
      assert.equal(JSON.parse(request.body!).symbol, '$value')
      assert.equal(
        parseCurl("curl https://example.test --json '{}' -H 'Content-Type: custom/type'").headers[
          'Content-Type'
        ],
        'custom/type',
      )
      assert.equal(
        parseCurl("curl https://example.test -H 'X-Test: a' -H 'x-test: b'").headers['X-Test'],
        'a, b',
      )
    },
  )
  await check(
    'curl handles line continuation, ANSI-C escaped bodies, query encoding and basic credentials',
    () => {
      assert.deepEqual(shellWords("curl \\\n'https://example.test' --data-raw $'line1\\nline2'"), [
        'curl',
        'https://example.test',
        '--data-raw',
        'line1\nline2',
      ])
      assert.equal(
        parseCurl("curl -G https://example.test --data-urlencode 'q=a b' -u 'user:pass'").url,
        'https://example.test/?q=a%20b',
      )
      assert.equal(
        parseCurl("curl https://example.test -u 'user:pass'").headers.Authorization,
        'Basic dXNlcjpwYXNz',
      )
      assert.throws(() => parseCurl('curl https://example.test; rm -rf /'), /shell operators/)
      assert.throws(() => parseCurl('curl "https://example.test/$SECRET"'), /variables/)
      assert.throws(
        () => parseCurl('curl https://example.test --data-binary @private.txt'),
        /local file/,
      )
    },
  )
  await check(
    'generated fetch code executes against a local mock with the original request parameters',
    async () => {
      let captured: unknown
      const code = convertCurl(command, 'fetch')
      const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
      await new AsyncFunction('fetch', code)(async (url: string, options: unknown) => {
        captured = { url, options }
        return { text: async () => 'ok' }
      })
      const request = captured as {
        url: string
        options: { method: string; headers: Record<string, string>; body: string }
      }
      assert.equal(request.options.method, 'POST')
      assert.equal(request.options.headers['X-Request'], 'sample')
      assert.equal(JSON.parse(request.options.body).symbol, '$value')
    },
  )
  await check('generated Axios code preserves its method, headers and body', () => {
    const code = convertCurl(command, 'axios'),
      start = code.indexOf('axios(') + 6,
      end = code.lastIndexOf(');\nconsole')
    const options = JSON.parse(code.slice(start, end))
    assert.equal(options.method, 'POST')
    assert.equal(options.headers['X-Request'], 'sample')
    assert.equal(JSON.parse(options.data).symbol, '$value')
  })
  await check(
    'Python conversion is syntactically valid and Go/PHP retain their request headers and bodies',
    () => {
      const python = convertCurl(command, 'python')
      execFileSync('python3', ['-c', 'import ast,sys;ast.parse(sys.stdin.read())'], {
        input: python,
      })
      for (const target of ['go', 'php']) {
        const code = convertCurl(command, target)
        assert.ok(code.includes('X-Request'))
        assert.ok(code.includes('sample'))
        assert.ok(code.includes('POST'))
        assert.ok(code.includes('$value'))
      }
      assert.throws(
        () => convertCurl('curl -X GET https://example.test -d x=1', 'fetch'),
        /cannot send/,
      )
    },
  )
  await check(
    'code screenshots include real syntax colors, language/theme/font/layout options and escaped source',
    async () => {
      const result = await codeToImage(
        'const answer = 42;\nconsole.log("<script>alert(1)</script>");',
        input('code-to-image', '', {
          language: 'javascript',
          theme: 'light',
          font: 'courier',
          lineNumbers: 'true',
          title: '<sample>',
          fontSize: '20',
        }),
      )
      const svg = await result.files![0]!.blob.text()
      assert.ok(svg.includes('fill="#7c3aed"'))
      assert.ok(svg.includes('fill="#c2410c"'))
      assert.ok(svg.includes('Courier New'))
      assert.ok(svg.includes('&lt;script&gt;'))
      assert.ok(!svg.includes('<script>'))
      assert.ok(svg.includes('&lt;sample&gt;'))
      assert.equal(
        new XMLParser({ ignoreAttributes: false }).parse(svg).svg['@_xmlns'],
        'http://www.w3.org/2000/svg',
      )
      await assert.rejects(
        () => codeToImage('x', input('code-to-image', '', { theme: '__proto__' })),
        /Choose midnight/,
      )
    },
  )
  console.log(
    `\n${checks} developer and security scenarios passed (including real crypto, OpenSSH, RFC6238, DST and parsers).`,
  )
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
