import { bytesToBase64, utf8 } from '../common'
export type CurlRequest = {
  url: string
  method: string
  headers: Record<string, string>
  body?: string
  followRedirects: boolean
}
/** Tokenize a command as data. No shell expansion, subprocess or network call. */
export function shellWords(source: string): string[] {
  const tokens: string[] = []
  let token = '',
    started = false,
    ansi = false,
    quote: '' | "'" | '"' = ''
  if (source.includes('\0')) throw new Error('A shell command cannot contain NUL bytes.')
  for (let n = 0; n < source.length; n++) {
    const ch = source[n]!
    if (quote === "'") {
      if (ch === "'") {
        quote = ''
        ansi = false
      } else if (ansi && ch === '\\') {
        const rest = source.slice(n + 1),
          escape = /^(?:x([\da-f]{2})|u([\da-f]{4})|U([\da-f]{8})|([0-7]{1,3})|(.))/i.exec(rest)
        if (!escape) throw new Error('Unfinished ANSI-C string escape.')
        let value: string
        if (escape[1] || escape[2] || escape[3] || escape[4]) {
          const point = parseInt(
            escape[1] || escape[2] || escape[3] || escape[4]!,
            escape[4] ? 8 : 16,
          )
          if (point === 0 || point > 0x10ffff || ((escape[1] || escape[4]) && point >= 128))
            throw new Error('Paste binary byte escapes as a UTF-8 request body instead.')
          value = String.fromCodePoint(point)
        } else {
          const values: Record<string, string> = {
            n: '\n',
            r: '\r',
            t: '\t',
            b: '\b',
            f: '\f',
            v: '\v',
            a: '\x07',
            e: '\x1b',
            E: '\x1b',
            "'": "'",
            '"': '"',
            '\\': '\\',
          }
          value = values[escape[5]!] ?? '\\' + escape[5]
        }
        token += value
        n += escape[0].length
      } else token += ch
      continue
    }
    if (!quote && ch === '$' && source[n + 1] === "'") {
      quote = "'"
      ansi = true
      started = true
      n++
      continue
    }
    if (ch === '\\' && source[n + 1] === '\n') {
      n++
      continue
    }
    if (ch === '\\' && source[n + 1] === '\r' && source[n + 2] === '\n') {
      n += 2
      continue
    }
    if (ch === '\\') {
      const next = source[++n]
      if (next === undefined) throw new Error('The command ends with an unfinished escape.')
      token += quote === '"' && !['$', '`', '"', '\\'].includes(next) ? '\\' + next : next
      started = true
      continue
    }
    if (quote === '"') {
      if (ch === '"') quote = ''
      else if (ch === '$' || ch === '`')
        throw new Error(
          'Replace shell variables or command substitutions with literal values first.',
        )
      else token += ch
      continue
    }
    if (ch === "'" || ch === '"') {
      quote = ch
      started = true
      continue
    }
    if (/\s/.test(ch)) {
      if (started) {
        tokens.push(token)
        token = ''
        started = false
      }
      continue
    }
    if (/[;$`|&<>]/.test(ch))
      throw new Error(
        'Convert one curl command with literal values; quote URLs and payloads and remove shell operators.',
      )
    token += ch
    started = true
  }
  if (quote) throw new Error('Close the command’s quoted string.')
  if (started) tokens.push(token)
  return tokens
}
export function parseCurl(source: string): CurlRequest {
  const tokens = shellWords(source.trim())
  if (!/^(?:curl|curl\.exe)$/.test(tokens.shift() || ''))
    throw new Error('Enter a command beginning with curl.')
  let url = '',
    method = '',
    head = false,
    get = false,
    followRedirects = false
  const headers: Record<string, string> = {},
    payload: string[] = []
  const explicitHeaders = new Set<string>()
  const setHeader = (name: string, value: string, explicit = true) => {
    if (!/^[!#$%&'*+.^_`|~\w-]+$/.test(name) || /[\r\n]/.test(value))
      throw new Error('Use a valid one-line HTTP header.')
    const existing = Object.keys(headers).find((key) => key.toLowerCase() === name.toLowerCase())
    headers[existing || name] =
      existing && explicitHeaders.has(name.toLowerCase()) && explicit
        ? headers[existing] + (name.toLowerCase() === 'cookie' ? '; ' : ', ') + value
        : value
    if (explicit) explicitHeaders.add(name.toLowerCase())
  }
  const argument = (index: number, name: string) => {
    if (tokens[index] === undefined) throw new Error(`${name} needs a value.`)
    return tokens[index]!
  }
  for (let index = 0; index < tokens.length; index++) {
    let item = tokens[index]!,
      inline: string | undefined
    if (item.startsWith('--') && item.includes('=')) {
      const at = item.indexOf('=')
      inline = item.slice(at + 1)
      item = item.slice(0, at)
    }
    if (/^-[HXdbuA](?!$)/.test(item)) {
      inline = item.slice(2)
      item = item.slice(0, 2)
    }
    const value = () => (inline === undefined ? argument(++index, item) : inline)
    if (/^-[sSfLI]{2,}$/.test(item)) {
      if (item.includes('L')) followRedirects = true
      if (item.includes('I')) head = true
      continue
    }
    if (
      [
        '-s',
        '-S',
        '--silent',
        '--show-error',
        '--compressed',
        '--globoff',
        '-f',
        '--fail',
        '--fail-with-body',
      ].includes(item)
    )
      continue
    if (['-L', '--location'].includes(item)) {
      followRedirects = true
      continue
    }
    if (['-I', '--head'].includes(item)) {
      head = true
      continue
    }
    if (['-G', '--get'].includes(item)) {
      get = true
      continue
    }
    if (['-X', '--request'].includes(item)) {
      method = value().toUpperCase()
      continue
    }
    if (item === '--url') {
      if (url) throw new Error('Convert one request URL at a time.')
      url = value()
      continue
    }
    if (['-H', '--header'].includes(item)) {
      const header = value(),
        colon = header.indexOf(':')
      if (colon < 1) throw new Error('Headers use Name: value.')
      setHeader(header.slice(0, colon).trim(), header.slice(colon + 1).trim())
      continue
    }
    if (['-u', '--user'].includes(item)) {
      setHeader('Authorization', 'Basic ' + bytesToBase64(utf8(value())))
      continue
    }
    if (['-A', '--user-agent'].includes(item)) {
      setHeader('User-Agent', value())
      continue
    }
    if (['-b', '--cookie'].includes(item)) {
      const cookie = value()
      if (cookie.startsWith('@') || !cookie.includes('='))
        throw new Error('Paste cookie values; cookie files cannot be read.')
      setHeader('Cookie', cookie)
      continue
    }
    if (
      ['-d', '--data', '--data-raw', '--data-binary', '--data-urlencode', '--json'].includes(item)
    ) {
      let data = value()
      if (item !== '--data-raw' && data.startsWith('@'))
        throw new Error('Paste the request body instead of referencing a local file.')
      if (item === '--data-urlencode') {
        const equal = data.indexOf('=')
        data =
          equal >= 0
            ? data.slice(0, equal + 1) + encodeURIComponent(data.slice(equal + 1))
            : encodeURIComponent(data)
      }
      payload.push(data)
      if (item === '--json') {
        if (!Object.keys(headers).some((h) => h.toLowerCase() === 'content-type'))
          setHeader('Content-Type', 'application/json', false)
        if (!Object.keys(headers).some((h) => h.toLowerCase() === 'accept'))
          setHeader('Accept', 'application/json', false)
      }
      continue
    }
    if (item.startsWith('-'))
      throw new Error(
        `Unsupported curl option ${item}. Remove it or convert its effect explicitly; it will not be silently dropped.`,
      )
    if (url) throw new Error('Convert one request URL at a time.')
    url = item
  }
  if (!url) throw new Error('Include an HTTP or HTTPS URL.')
  const parsed = new URL(url)
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Use an HTTP or HTTPS URL.')
  let body = payload.length ? payload.join('&') : undefined
  if (get && body) {
    parsed.search += (parsed.search ? '&' : '?') + body
    body = undefined
  }
  if (
    body !== undefined &&
    !Object.keys(headers).some((name) => name.toLowerCase() === 'content-type')
  )
    setHeader('Content-Type', 'application/x-www-form-urlencoded')
  method = method || (head ? 'HEAD' : get ? 'GET' : body !== undefined ? 'POST' : 'GET')
  if (!/^[A-Z][A-Z0-9!#$%&'*+.^_`|~-]*$/.test(method)) throw new Error('Use a valid HTTP method.')
  return { url: parsed.href, method, headers, body, followRedirects }
}
const js = (value: unknown) => JSON.stringify(value, null, 2)
const php = (value: string) => "'" + value.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'"
export function convertCurl(source: string, target = 'fetch'): string {
  const request = parseCurl(source),
    { url, method, headers, body, followRedirects } = request
  if (target === 'fetch') {
    if (['GET', 'HEAD'].includes(method) && body !== undefined)
      throw new Error(
        'Browser fetch cannot send a GET/HEAD request body. Choose Axios, Python, Go or PHP.',
      )
    return `const response = await fetch(${js(url)}, ${js({ method, headers, ...(body === undefined ? {} : { body }), redirect: followRedirects ? 'follow' : 'manual' })});\nconst result = await response.text();`
  }
  if (target === 'axios')
    return `import axios from 'axios';\n\nconst response = await axios(${js({ url, method, headers, ...(body === undefined ? {} : { data: body }), maxRedirects: followRedirects ? 20 : 0 })});\nconsole.log(response.data);`
  if (target === 'python')
    return `import requests\n\nresponse = requests.request(\n    method=${js(method)},\n    url=${js(url)},\n    headers=${js(headers).replace(/\n/g, '\n    ')},\n    ${body === undefined ? '' : `data=${js(body)},\n    `}allow_redirects=${followRedirects ? 'True' : 'False'},\n)\nprint(response.text)`
  if (target === 'go')
    return `package main\n\nimport (\n  "fmt"\n  "io"\n  "net/http"\n  "strings"\n)\n\nfunc main() {\n  body := strings.NewReader(${js(body || '')})\n  request, err := http.NewRequest(${js(method)}, ${js(url)}, body)\n  if err != nil { panic(err) }\n${Object.entries(
      headers,
    )
      .map(([name, value]) => `  request.Header.Set(${js(name)}, ${js(value)})`)
      .join(
        '\n',
      )}\n  client := &http.Client{${followRedirects ? '' : 'CheckRedirect: func(req *http.Request, via []*http.Request) error { return http.ErrUseLastResponse },'}}\n  response, err := client.Do(request)\n  if err != nil { panic(err) }\n  defer response.Body.Close()\n  result, err := io.ReadAll(response.Body)\n  if err != nil { panic(err) }\n  fmt.Println(string(result))\n}`
  if (target === 'php')
    return `<?php\n$handle = curl_init();\ncurl_setopt_array($handle, [\n  CURLOPT_URL => ${php(url)},\n  CURLOPT_CUSTOMREQUEST => ${php(method)},\n  CURLOPT_RETURNTRANSFER => true,\n  CURLOPT_FOLLOWLOCATION => ${followRedirects ? 'true' : 'false'},\n  CURLOPT_HTTPHEADER => [${Object.entries(
      headers,
    )
      .map(([name, value]) => php(name + ': ' + value))
      .join(
        ', ',
      )}],\n${body === undefined ? '' : `  CURLOPT_POSTFIELDS => ${php(body)},\n`}]);\n$result = curl_exec($handle);\nif ($result === false) { throw new RuntimeException(curl_error($handle)); }\ncurl_close($handle);\necho $result;`
  throw new Error('Choose fetch, axios, python, go or php.')
}
