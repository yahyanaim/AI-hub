import type { KitInput, KitResult } from '../types'
import {
  base64ToBytes,
  base64url,
  bytesToBase64,
  bytesToHex,
  escapeHtml,
  hash,
  inputText,
  num,
  opt,
  randomInt,
  textResult,
  utf8,
} from '../common'
import { runText } from './text'

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0,
    value = 0,
    out = ''
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += alphabet[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits) out += alphabet[(value << (5 - bits)) & 31]
  return out
}
export function base32Decode(text: string): Uint8Array {
  let bits = 0,
    value = 0
  const out: number[] = []
  for (const c of text.toUpperCase().replace(/[\s=-]/g, '')) {
    const n = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c)
    if (n < 0) throw new Error('Invalid Base32 value.')
    value = (value << 5) | n
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return new Uint8Array(out)
}
export async function jwtSign(header: object, payload: object, secret: string): Promise<string> {
  if (!secret) throw new Error('Enter an HMAC secret.')
  const body =
    base64url(utf8(JSON.stringify(header))) + '.' + base64url(utf8(JSON.stringify(payload)))
  const key = await crypto.subtle.importKey(
    'raw',
    utf8(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  return body + '.' + base64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, utf8(body))))
}
const morse: Record<string, string> = {
  a: '.-',
  b: '-...',
  c: '-.-.',
  d: '-..',
  e: '.',
  f: '..-.',
  g: '--.',
  h: '....',
  i: '..',
  j: '.---',
  k: '-.-',
  l: '.-..',
  m: '--',
  n: '-.',
  o: '---',
  p: '.--.',
  q: '--.-',
  r: '.-.',
  s: '...',
  t: '-',
  u: '..-',
  v: '...-',
  w: '.--',
  x: '-..-',
  y: '-.--',
  z: '--..',
  '0': '-----',
  '1': '.----',
  '2': '..---',
  '3': '...--',
  '4': '....-',
  '5': '.....',
  '6': '-....',
  '7': '--...',
  '8': '---..',
  '9': '----.',
  '.': '.-.-.-',
  ',': '--..--',
  '?': '..--..',
}
const status: Record<number, string> = {
  100: 'Continue',
  101: 'Switching Protocols',
  200: 'OK',
  201: 'Created',
  202: 'Accepted',
  204: 'No Content',
  206: 'Partial Content',
  301: 'Moved Permanently',
  302: 'Found',
  303: 'See Other',
  304: 'Not Modified',
  307: 'Temporary Redirect',
  308: 'Permanent Redirect',
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  408: 'Request Timeout',
  409: 'Conflict',
  410: 'Gone',
  413: 'Content Too Large',
  415: 'Unsupported Media Type',
  418: "I'm a teapot",
  422: 'Unprocessable Content',
  425: 'Too Early',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  501: 'Not Implemented',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
  504: 'Gateway Timeout',
}
const mime: Record<string, string> = {
  txt: 'text/plain',
  html: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  json: 'application/json',
  csv: 'text/csv',
  xml: 'application/xml',
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  gif: 'image/gif',
  zip: 'application/zip',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  mp4: 'video/mp4',
  webm: 'video/webm',
  woff2: 'font/woff2',
  wasm: 'application/wasm',
}
const regexLibrary = {
  email: '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}',
  URL: 'https?:\\/\\/[^\\s<>]+',
  ISODate: '\\d{4}-\\d{2}-\\d{2}',
  integer: '^-?\\d+$',
  hexColor: '^#[0-9a-fA-F]{6}$',
  UUID: '[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}',
}
const shellQuote = (s: string) => "'" + s.replace(/'/g, "'\\''") + "'"
function ipv4(text: string): bigint {
  const parts = text.split('.').map(Number)
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255))
    throw new Error('Enter a valid IPv4 address.')
  return parts.reduce((v, p) => (v << 8n) | BigInt(p), 0n)
}
const ipString = (ip: bigint) => [24n, 16n, 8n, 0n].map((n) => Number((ip >> n) & 255n)).join('.')
function ipv6(text: string): bigint {
  if (!/^[\da-f:]+$/i.test(text) || text.split('::').length > 2)
    throw new Error('Enter an IPv6 address using hexadecimal groups.')
  let parts = text.split(':')
  const empty = parts.indexOf('')
  if (empty >= 0) {
    const sides = text.split('::')
    const a = sides[0] ? sides[0].split(':') : [],
      b = sides[1] ? sides[1].split(':') : []
    parts = [...a, ...Array(8 - a.length - b.length).fill('0'), ...b]
  }
  if (parts.length !== 8 || parts.some((p) => !/^[\da-f]{1,4}$/i.test(p)))
    throw new Error('Invalid IPv6 address.')
  return parts.reduce((v, p) => (v << 16n) | BigInt('0x' + p), 0n)
}
const ipv6String = (ip: bigint) =>
  Array.from({ length: 8 }, (_, i) => ((ip >> BigInt((7 - i) * 16)) & 65535n).toString(16)).join(
    ':',
  )
function network(text: string, prefix: number) {
  const [raw, supplied] = text.trim().split('/')
  const p = supplied === undefined ? prefix : Number(supplied),
    ip = ipv4(raw!)
  if (!Number.isInteger(p) || p < 0 || p > 32) throw new Error('IPv4 prefix must be from 0 to 32.')
  const count = 1n << BigInt(32 - p),
    start = (ip / count) * count,
    end = start + count - 1n
  return {
    address: raw,
    CIDR: `${ipString(start)}/${p}`,
    prefix: p,
    mask: ipString(((1n << 32n) - 1n) ^ (count - 1n)),
    start,
    end,
    count,
  }
}
export const DEVELOPER_SLUGS =
  'css-formatter css-playground code-to-image unicode-inspector timestamp-converter mime-lookup url-cleaner utm-builder jwt-decoder base64 hash-generator uuid-generator jwt-generator regex-tester diff-checker regex-library base64-decode url-encoder url-decoder html-entities html-decode nanoid-generator sql-formatter sql-minifier yaml-formatter xml-formatter xml-validator cron-helper http-status user-agent browser-info keyboard-tester hex-encoder hex-decoder binary-converter ascii-converter octal-converter unicode-converter code-point-converter base32-encoder rot13 morse-code url-parser utm-cleaner query-string-builder query-string-parser http-client curl-converter curl-generator fetch-generator axios-generator httpie-generator http-headers-reference git-commands ascii-table gitignore-generator conventional-commit git-branch-name semver-calculator semver-parser github-url-parser sql-in-clause html-formatter html-minifier css-minifier html-playground javascript-playground regex-escape regex-splitter regex-match-extractor subnet-calculator cidr-splitter ip-range-to-cidr ipv6-calculator ip-converter chmod-calculator'.split(
    ' ',
  )
export async function runDeveloper(slug: string, input: KitInput): Promise<KitResult> {
  const text = await inputText(input),
    s = text.trim()
  switch (slug) {
    case 'base64':
      return textResult(
        bytesToBase64(
          input.files[0] ? new Uint8Array(await input.files[0].arrayBuffer()) : utf8(text),
        ),
      )
    case 'base64-decode':
      return textResult(new TextDecoder('utf-8', { fatal: true }).decode(base64ToBytes(s)))
    case 'url-encoder':
      return textResult(encodeURIComponent(text))
    case 'url-decoder':
      return textResult(decodeURIComponent(text.replace(/\+/g, ' ')))
    case 'html-entities':
      return textResult(escapeHtml(text))
    case 'html-decode':
      return textResult(
        text.replace(
          /&#(x[\da-f]+|\d+);|&(amp|lt|gt|quot|apos|nbsp);/gi,
          (_, n: string, name: string) =>
            n
              ? String.fromCodePoint(
                  n[0]!.toLowerCase() === 'x' ? parseInt(n.slice(1), 16) : Number(n),
                )
              : { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[
                  name.toLowerCase()
                ]!,
        ),
      )
    case 'hash-generator':
      return textResult(
        await hash(
          input.files[0] ? await input.files[0].arrayBuffer() : utf8(text),
          opt(input, 'algorithm', 'SHA-256'),
        ),
      )
    case 'uuid-generator':
      return textResult(
        Array.from({ length: Math.min(1000, Math.max(1, num(input, 'count', 1))) }, () =>
          crypto.randomUUID(),
        ).join('\n'),
      )
    case 'nanoid-generator':
      return textResult(
        Array.from({ length: Math.min(1000, Math.max(1, num(input, 'count', 1))) }, () =>
          Array.from(
            { length: 21 },
            () => '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz-'[randomInt(64)],
          ).join(''),
        ).join('\n'),
      )
    case 'jwt-generator':
      return textResult(
        await jwtSign({ alg: 'HS256', typ: 'JWT' }, JSON.parse(text), opt(input, 'secret')),
      )
    case 'jwt-decoder': {
      const pieces = s.split('.')
      if (pieces.length !== 3) throw new Error('Enter a JWT with three dot-separated parts.')
      const header: unknown = JSON.parse(new TextDecoder().decode(base64ToBytes(pieces[0]!)))
      const result: Record<string, unknown> = {
        header,
        payload: JSON.parse(new TextDecoder().decode(base64ToBytes(pieces[1]!))),
        signatureVerified: false,
      }
      if (opt(input, 'secret')) {
        if (!header || typeof header !== 'object' || !('alg' in header) || header.alg !== 'HS256')
          throw new Error(
            'Signature verification supports HS256. Remove the secret to decode other algorithms.',
          )
        const key = await crypto.subtle.importKey(
          'raw',
          utf8(opt(input, 'secret')),
          { name: 'HMAC', hash: 'SHA-256' },
          false,
          ['verify'],
        )
        result.signatureVerified = await crypto.subtle.verify(
          'HMAC',
          key,
          base64ToBytes(pieces[2]!),
          utf8(`${pieces[0]}.${pieces[1]}`),
        )
      }
      return textResult(result)
    }
    case 'regex-library':
      return textResult(regexLibrary)
    case 'regex-escape':
      return textResult(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    case 'regex-tester':
    case 'regex-match-extractor':
    case 'regex-splitter': {
      const pattern = opt(input, 'pattern'),
        flags = opt(input, 'flags', 'gi'),
        re = new RegExp(pattern, flags)
      if (slug === 'regex-splitter') return textResult(text.split(re))
      if (slug === 'regex-match-extractor')
        return textResult(
          Array.from(
            text.matchAll(new RegExp(pattern, flags.includes('g') ? flags : flags + 'g')),
            (m) => m[0],
          ).join('\n'),
        )
      return textResult({
        matches: Array.from(
          text.matchAll(new RegExp(pattern, flags.includes('g') ? flags : flags + 'g')),
          (m) => ({ match: m[0], index: m.index, groups: m.slice(1), namedGroups: m.groups }),
        ),
        replaced: text.replace(re, opt(input, 'replace')),
      })
    }
    case 'diff-checker':
      return runText('text-diff', input)
    case 'hex-encoder':
      return textResult(bytesToHex(utf8(text)))
    case 'hex-decoder': {
      const value = s.replace(/\s/g, '')
      if (!/^(?:[\da-f]{2})*$/i.test(value)) throw new Error('Enter pairs of hexadecimal digits.')
      return textResult(
        new TextDecoder().decode(
          new Uint8Array(value.match(/../g)?.map((v) => parseInt(v, 16)) || []),
        ),
      )
    }
    case 'binary-converter':
      return textResult(
        /^[01\s]+$/.test(s)
          ? s
              .split(/\s+/)
              .map((v) => String.fromCodePoint(parseInt(v, 2)))
              .join('')
          : Array.from(text, (c) => c.codePointAt(0)!.toString(2).padStart(8, '0')).join(' '),
      )
    case 'octal-converter':
      return textResult(
        /^[0-7\s]+$/.test(s)
          ? s
              .split(/\s+/)
              .map((v) => String.fromCodePoint(parseInt(v, 8)))
              .join('')
          : Array.from(text, (c) => c.codePointAt(0)!.toString(8)).join(' '),
      )
    case 'ascii-converter':
      return textResult(
        /^\d+(?:\s+\d+)*$/.test(s)
          ? s
              .split(/\s+/)
              .map((v) => String.fromCodePoint(Number(v)))
              .join('')
          : Array.from(text, (c) => c.codePointAt(0)).join(' '),
      )
    case 'unicode-converter':
    case 'code-point-converter':
      return textResult(
        /^(?:U\+[\da-f]+\s*)+$/i.test(s)
          ? s
              .split(/\s+/)
              .map((v) => String.fromCodePoint(parseInt(v.slice(2), 16)))
              .join('')
          : Array.from(
              text,
              (c) => 'U+' + c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0'),
            ).join(' '),
      )
    case 'unicode-inspector':
      return textResult(
        Array.from(text, (c) => ({
          character: c,
          codePoint: 'U+' + c.codePointAt(0)!.toString(16).toUpperCase(),
          UTF16Units: c.length,
          UTF8Bytes: [...utf8(c)],
        })),
      )
    case 'base32-encoder':
      return textResult(
        opt(input, 'mode') === 'decode'
          ? new TextDecoder('utf-8', { fatal: true }).decode(base32Decode(text))
          : base32Encode(utf8(text)),
      )
    case 'rot13':
      return textResult(
        text.replace(/[a-zA-Z]/g, (c) =>
          String.fromCharCode(c.charCodeAt(0) + (c.toLowerCase() <= 'm' ? 13 : -13)),
        ),
      )
    case 'morse-code':
      return textResult(
        /^[.\-/\s]+$/.test(s)
          ? s
              .split(/\s*\/\s*/)
              .map((w) =>
                w
                  .split(/\s+/)
                  .map((v) => Object.entries(morse).find(([, m]) => m === v)?.[0] || '?')
                  .join(''),
              )
              .join(' ')
          : text
              .toLowerCase()
              .split(/\s+/)
              .map((w) => Array.from(w, (c) => morse[c] || '?').join(' '))
              .join(' / '),
      )
    case 'timestamp-converter': {
      const d = /^-?\d+$/.test(s) ? new Date(Number(s) * (s.length > 11 ? 1 : 1000)) : new Date(s)
      return textResult({
        ISO: d.toISOString(),
        unixSeconds: d.valueOf() / 1000,
        unixMilliseconds: d.valueOf(),
        UTC: d.toUTCString(),
      })
    }
    case 'mime-lookup': {
      const ext = s.split('.').pop()!.toLowerCase()
      return textResult(
        mime[ext]
          ? { extension: ext, mime: mime[ext] }
          : Object.fromEntries(Object.entries(mime).filter(([, v]) => v.includes(s))),
      )
    }
    case 'url-cleaner':
    case 'utm-cleaner':
    case 'url-parser':
    case 'utm-builder':
    case 'github-url-parser': {
      const url = new URL(s)
      if (slug === 'url-parser')
        return textResult({
          protocol: url.protocol,
          host: url.host,
          hostname: url.hostname,
          port: url.port,
          pathname: url.pathname,
          search: url.search,
          hash: url.hash,
          parameters: [...url.searchParams],
        })
      if (slug === 'github-url-parser') {
        if (url.hostname !== 'github.com') throw new Error('Enter a github.com URL.')
        const [owner, repo, type, ref, ...path] = url.pathname.split('/').filter(Boolean)
        return textResult({
          owner,
          repo,
          type,
          ref,
          path: path.join('/'),
          cloneURL: `https://github.com/${owner}/${repo}.git`,
        })
      }
      if (slug === 'utm-builder') {
        for (const key of ['source', 'medium', 'campaign'])
          if (opt(input, key)) url.searchParams.set('utm_' + key, opt(input, key))
      } else
        for (const key of [...url.searchParams.keys()])
          if (/^utm_|^(fbclid|gclid|msclkid|mc_cid|mc_eid)$/i.test(key))
            url.searchParams.delete(key)
      return textResult(url.href)
    }
    case 'query-string-parser':
      return textResult(
        [...new URLSearchParams(s.replace(/^\?/, ''))].reduce<Record<string, string[]>>(
          (o, [k, v]) => {
            if (!Object.hasOwn(o, k)) Object.defineProperty(o, k, { value: [], enumerable: true })
            o[k]!.push(v)
            return o
          },
          Object.create(null),
        ),
      )
    case 'query-string-builder':
      return textResult(new URLSearchParams(JSON.parse(text)).toString())
    case 'sql-in-clause':
      return textResult(
        'IN (' +
          s
            .split(/[\n,]+/)
            .map((v) => "'" + v.trim().replace(/'/g, "''") + "'")
            .join(', ') +
          ')',
      )
    case 'sql-formatter':
    case 'sql-minifier': {
      const { format } = await import('sql-formatter')
      const formatted = format(text)
      return textResult(slug === 'sql-minifier' ? formatted.replace(/\s+/g, ' ').trim() : formatted)
    }
    case 'yaml-formatter': {
      const yaml = await import('yaml')
      return textResult(yaml.stringify(yaml.parse(text, { maxAliasCount: 100 })))
    }
    case 'css-formatter':
    case 'html-formatter': {
      const library = await import('js-beautify')
      const beautify = library.default || library
      return textResult(
        slug === 'css-formatter'
          ? beautify.css(text, { indent_size: 2 })
          : beautify.html(text, { indent_size: 2 }),
      )
    }
    case 'html-minifier': {
      const { minify } = await import('html-minifier-terser/dist/htmlminifier.esm.bundle')
      return textResult(
        await minify(text, {
          collapseWhitespace: true,
          removeComments: true,
          conservativeCollapse: true,
        }),
      )
    }
    case 'css-minifier': {
      const { minify } = await import('csso')
      return textResult(minify(text).css)
    }
    case 'xml-validator':
    case 'xml-formatter': {
      const { XMLValidator } = await import('fast-xml-parser')
      const result = XMLValidator.validate(text)
      if (result !== true) throw new Error(result.err.msg + ' at line ' + result.err.line)
      if (slug === 'xml-validator') return textResult('Valid XML')
      const library = await import('js-beautify')
      return textResult(
        (library.default || library).html(text, { indent_size: 2, extra_liners: [] }),
      )
    }
    case 'html-playground':
      return { html: text, text }
    case 'css-playground':
      return {
        html: `<style>${text.replace(/<\/style/gi, '')}</style>${input.secondary || '<div class="preview">Preview your CSS</div>'}`,
        text,
      }
    case 'javascript-playground':
      return {
        html: `<pre id="output"></pre><script>const output=document.querySelector('#output');console.log=(...args)=>output.textContent+=args.map(v=>typeof v==='object'?JSON.stringify(v):String(v)).join(' ')+'\\n';window.onerror=(message)=>{output.textContent+=message};<\/script><script>${text.replace(/<\/script/gi, '<\\/script')}<\/script>`,
        text,
      }
    case 'code-to-image': {
      const lines = text.split('\n'),
        width = Math.min(4000, Math.max(400, ...lines.map((l) => Array.from(l).length * 9 + 48))),
        height = lines.length * 22 + 48
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" rx="20" fill="#152033"/><g fill="#f1f5f9" font-family="monospace" font-size="15">${lines.map((l, n) => `<text x="24" y="${n * 22 + 36}">${escapeHtml(l)}</text>`).join('')}</g></svg>`
      return {
        files: [{ name: 'code.svg', blob: new Blob([svg], { type: 'image/svg+xml' }) }],
        preview: 'image',
      }
    }
    case 'http-status':
      return textResult(
        s ? { code: s, meaning: status[Number(s)] || 'No entry in this reference.' } : status,
      )
    case 'http-headers-reference':
      return textResult({
        'Content-Type': 'Media type of the representation.',
        Authorization: 'Credentials for HTTP authentication.',
        Accept: 'Media types accepted by the client.',
        'Cache-Control': 'Caching directives, e.g. private, max-age=60.',
        ETag: 'Identifier for a specific resource version.',
        'If-None-Match': 'Conditional request against a cached ETag.',
        'Content-Security-Policy': 'Restrictions on resources loaded by the page.',
        'Access-Control-Allow-Origin': 'Origins allowed to read a cross-origin response.',
        'Retry-After': 'Suggested delay before retrying.',
        Vary: 'Request headers that affect the selected representation.',
      })
    case 'ascii-table':
      return textResult(
        Array.from({ length: 128 }, (_, code) => ({
          decimal: code,
          hex: code.toString(16).padStart(2, '0'),
          character: code < 32 || code === 127 ? 'control' : String.fromCharCode(code),
        })),
      )
    case 'git-commands':
      return textResult({
        status: 'git status --short',
        branches: 'git branch --all',
        history: 'git log --oneline --graph --decorate',
        diff: 'git diff',
        stage: 'git add <path>',
        commit: 'git commit -m "message"',
        branch: 'git switch -c <branch>',
        fetch: 'git fetch origin',
        pull: 'git pull --ff-only',
        push: 'git push -u origin HEAD',
        restore: 'git restore <path>',
        undoCommitKeepingChanges: 'git reset --soft HEAD~1',
      })
    case 'gitignore-generator':
      return textResult(
        [
          '.DS_Store',
          'Thumbs.db',
          '.env',
          '.env.*',
          '!.env.example',
          ...(s.toLowerCase().includes('python')
            ? ['__pycache__/', '*.pyc', '.venv/', '.pytest_cache/']
            : []),
          ...(s.toLowerCase().includes('node') || !s
            ? ['node_modules/', '.next/', 'dist/', 'coverage/', '*.log']
            : []),
          ...(s.toLowerCase().includes('rust') ? ['target/'] : []),
          ...(s.toLowerCase().includes('java') ? ['*.class', 'build/', '.gradle/'] : []),
        ].join('\n'),
      )
    case 'conventional-commit':
      return textResult(
        `${opt(input, 'method', 'feat').toLowerCase()}${opt(input, 'source') ? '(' + opt(input, 'source') + ')' : ''}: ${s.replace(/\n/g, ' ').replace(/\.$/, '')}`,
      )
    case 'git-branch-name':
      return textResult(
        s
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, ''),
      )
    case 'semver-parser':
    case 'semver-calculator': {
      const m = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([\w.-]+))?(?:\+([\w.-]+))?$/.exec(
        s || opt(input, 'version'),
      )
      if (!m) throw new Error('Enter a semantic version such as 1.2.3-beta.1.')
      let major = Number(m[1]),
        minor = Number(m[2]),
        patch = Number(m[3])
      if (slug === 'semver-parser')
        return textResult({ major, minor, patch, prerelease: m[4], build: m[5] })
      const bump = opt(input, 'bump')
      if (bump === 'major') {
        major++
        minor = 0
        patch = 0
      } else if (bump === 'minor') {
        minor++
        patch = 0
      } else patch++
      return textResult(`${major}.${minor}.${patch}`)
    }
    case 'cron-helper': {
      const fields = s.split(/\s+/)
      if (fields.length !== 5 || fields.some((f) => !/^[\d*,/\-]+$/.test(f)))
        throw new Error('Use five cron fields: minute hour day month weekday.')
      return textResult(
        Object.fromEntries(
          [
            'minute (0–59)',
            'hour (0–23)',
            'day of month (1–31)',
            'month (1–12)',
            'weekday (0–6)',
          ].map((label, n) => [
            label,
            fields[n] === '*'
              ? 'every value'
              : fields[n]!.startsWith('*/')
                ? 'every ' + fields[n]!.slice(2)
                : fields[n],
          ]),
        ),
      )
    }
    case 'subnet-calculator':
    case 'cidr-splitter': {
      const net = network(s, num(input, 'prefix', 24))
      if (slug === 'cidr-splitter') {
        if (net.prefix >= 32) throw new Error('A /32 cannot be split further.')
        return textResult({
          subnets: [
            `${ipString(net.start)}/${net.prefix + 1}`,
            `${ipString(net.start + net.count / 2n)}/${net.prefix + 1}`,
          ],
        })
      }
      return textResult({
        ...net,
        start: ipString(net.start),
        end: ipString(net.end),
        count: net.count.toString(),
        usableHosts: (net.prefix < 31 ? net.count - 2n : net.count).toString(),
      })
    }
    case 'ip-range-to-cidr': {
      let start = ipv4(s),
        end = ipv4(input.secondary.trim())
      if (end < start) throw new Error('The end address must follow the start.')
      const out: string[] = []
      while (start <= end) {
        let bits = 0
        while (
          bits < 32 &&
          start % (1n << BigInt(bits + 1)) === 0n &&
          start + (1n << BigInt(bits + 1)) - 1n <= end
        )
          bits++
        out.push(ipString(start) + '/' + (32 - bits))
        start += 1n << BigInt(bits)
      }
      return textResult(out.join('\n'))
    }
    case 'ipv6-calculator': {
      const [raw, p] = s.split('/'),
        ip = ipv6(raw!),
        prefix = p === undefined ? num(input, 'prefix', 64) : Number(p)
      if (!Number.isInteger(prefix) || prefix < 0 || prefix > 128)
        throw new Error('Prefix must be from 0 to 128.')
      const count = 1n << BigInt(128 - prefix),
        start = (ip / count) * count
      return textResult({
        expanded: ipv6String(ip),
        network: ipv6String(start) + '/' + prefix,
        last: ipv6String(start + count - 1n),
        addresses: count.toString(),
      })
    }
    case 'ip-converter': {
      const v = s.includes('.') ? ipv4(s) : BigInt(s)
      if (v < 0n || v > 4294967295n) throw new Error('Value is outside the IPv4 range.')
      return textResult({
        IPv4: ipString(v),
        decimal: v.toString(),
        hex: v.toString(16).padStart(8, '0'),
        binary: v.toString(2).padStart(32, '0'),
      })
    }
    case 'chmod-calculator': {
      if (!/^[0-7]{3,4}$/.test(s)) throw new Error('Enter an octal mode, e.g. 755.')
      return textResult({
        mode: s,
        permissions: Array.from(s.slice(-3), (c) => {
          const n = Number(c)
          return (n & 4 ? 'r' : '-') + (n & 2 ? 'w' : '-') + (n & 1 ? 'x' : '-')
        }).join(''),
      })
    }
    case 'curl-generator':
    case 'fetch-generator':
    case 'axios-generator':
    case 'httpie-generator': {
      const url = new URL(s)
      if (!/^https?:$/.test(url.protocol)) throw new Error('Use an HTTP or HTTPS URL.')
      const method = opt(input, 'method', 'GET').toUpperCase(),
        body = input.secondary
      if (slug === 'curl-generator')
        return textResult(
          `curl -X ${shellQuote(method)} ${shellQuote(url.href)}${body ? ' -H ' + shellQuote('Content-Type: application/json') + ' --data-raw ' + shellQuote(body) : ''}`,
        )
      if (slug === 'httpie-generator')
        return textResult(
          `http ${shellQuote(method)} ${shellQuote(url.href)}${body ? " <<'BODY'\n" + body + '\nBODY' : ''}`,
        )
      const options = {
        method,
        ...(body ? { headers: { 'Content-Type': 'application/json' }, body } : {}),
      }
      return textResult(
        slug === 'fetch-generator'
          ? `const response = await fetch(${JSON.stringify(url.href)}, ${JSON.stringify(options, null, 2)});\nconst result = await response.text();`
          : `const response = await axios({\n  url: ${JSON.stringify(url.href)},\n  method: ${JSON.stringify(method)},\n  data: ${JSON.stringify(body || undefined)}\n});`,
      )
    }
    case 'curl-converter': {
      const match = /curl\s+(?:[^'"\s]+\s+)*['"]?(https?:\/\/[^'"\s]+)['"]?/.exec(s)
      if (!match) throw new Error('Enter a curl command containing an HTTP URL.')
      const method = /(?:-X|--request)\s+['"]?(\w+)/.exec(s)?.[1] || 'GET'
      return textResult(
        `fetch(${JSON.stringify(match[1])}, { method: ${JSON.stringify(method)} });`,
      )
    }
  }
  // DOM-only tools and deliberate outbound requests are handled by the workspace runtime.
  throw new Error(`Unknown developer operation: ${slug}`)
}
