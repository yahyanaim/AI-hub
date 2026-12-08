import type { KitInput } from '../types'
import { num, opt } from '../common'

export async function semverResult(
  text: string,
  input: KitInput,
  parser = false,
): Promise<unknown> {
  const semver = await import('semver')
  const version = semver.parse(text.trim() || opt(input, 'version', '1.2.3'))
  if (!version) throw new Error('Enter a semantic version such as 1.2.3-beta.1.')
  const mode = parser ? 'parse' : opt(input, 'semverMode', 'bump')
  if (mode === 'parse')
    return {
      version: version.version,
      major: version.major,
      minor: version.minor,
      patch: version.patch,
      prerelease: version.prerelease.join('.'),
      build: version.build.join('.'),
    }
  if (mode === 'compare') {
    const other = semver.parse(opt(input, 'otherVersion', input.secondary.trim() || '1.0.0'))
    if (!other) throw new Error('Enter a valid comparison version.')
    const comparison = semver.compare(version, other)
    return {
      version: version.version,
      other: other.version,
      comparison,
      relation: comparison < 0 ? 'less than' : comparison > 0 ? 'greater than' : 'equal',
      difference: semver.diff(version, other),
    }
  }
  if (mode === 'satisfies') {
    const range = opt(input, 'range', '^1.0.0')
    if (semver.validRange(range) === null) throw new Error('Enter a valid npm version range.')
    return {
      version: version.version,
      range,
      satisfies: semver.satisfies(version, range, {
        includePrerelease: opt(input, 'includePrerelease') === 'true',
      }),
    }
  }
  if (mode !== 'bump') throw new Error('Choose parse, compare, bump or range matching.')
  const bump = opt(input, 'bump', 'patch') || 'patch'
  if (!['major', 'minor', 'patch', 'premajor', 'preminor', 'prepatch', 'prerelease'].includes(bump))
    throw new Error('Choose a supported version increment.')
  const result = semver.inc(version, bump as 'patch', opt(input, 'identifier', 'beta'))
  if (!result) throw new Error('This version cannot be incremented.')
  return result
}

function describeCron(expression: string, timezone: string) {
  const macros: Record<string, string> = {
    '@yearly': 'Every year on January 1 at midnight',
    '@annually': 'Every year on January 1 at midnight',
    '@monthly': 'On the first day of every month at midnight',
    '@weekly': 'Every Sunday at midnight',
    '@daily': 'Every day at midnight',
    '@midnight': 'Every day at midnight',
    '@hourly': 'At the start of every hour',
  }
  if (macros[expression]) return macros[expression] + ` (${timezone})`
  const fields = expression.trim().split(/\s+/),
    names =
      fields.length === 6
        ? ['second', 'minute', 'hour', 'day of month', 'month', 'weekday']
        : ['minute', 'hour', 'day of month', 'month', 'weekday']
  const part = (value: string, label: string) =>
    value === '*'
      ? `every ${label}`
      : value.startsWith('*/')
        ? `every ${value.slice(2)} ${label}s`
        : `${label}: ${value}`
  return (
    fields.map((value, index) => part(value, names[index] || 'field')).join('; ') + ` (${timezone})`
  )
}
export async function cronResult(text: string, input: KitInput) {
  const { CronExpressionParser } = await import('cron-parser')
  const timezone = opt(input, 'timezone', 'UTC'),
    count = num(input, 'count', 10)
  if (!Number.isSafeInteger(count) || count < 1 || count > 25)
    throw new Error('Preview 1–25 upcoming runs.')
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone })
  } catch {
    throw new Error('Enter a valid IANA timezone, e.g. UTC or Europe/Paris.')
  }
  const current = opt(input, 'currentDate') ? new Date(opt(input, 'currentDate')) : new Date()
  if (!Number.isFinite(current.valueOf()))
    throw new Error('Enter a valid start date with an explicit timezone.')
  if (text.trim() === '@reboot')
    return {
      expression: '@reboot',
      description: 'Once when the cron service starts; its next startup time is not predictable.',
      timezone,
      after: current.toISOString(),
      nextRuns: [],
    }
  const interval = CronExpressionParser.parse(
    text.trim() === '@midnight' ? '@daily' : text.trim(),
    {
      currentDate: current,
      tz: timezone,
      hashSeed: 'aihubtools-cron-preview',
    },
  )
  const next = Array.from({ length: count }, () => {
    const date = interval.next().toDate()
    return {
      iso: date.toISOString(),
      local: new Intl.DateTimeFormat('en-GB', {
        timeZone: timezone,
        dateStyle: 'full',
        timeStyle: 'long',
      }).format(date),
    }
  })
  return {
    expression: interval.stringify(),
    description: describeCron(text.trim(), timezone),
    timezone,
    after: current.toISOString(),
    nextRuns: next,
  }
}

export function octalMode(value: string): number {
  if (!/^[0-7]{3,4}$/.test(value))
    throw new Error('Enter three or four octal digits, e.g. 755 or 4755.')
  return parseInt(value, 8)
}
export function unixSymbolic(mode: number): string {
  return [6, 3, 0]
    .map((shift, index) => {
      const bits = (mode >>> shift) & 7,
        special = mode & (index === 0 ? 0o4000 : index === 1 ? 0o2000 : 0o1000)
      return (
        (bits & 4 ? 'r' : '-') +
        (bits & 2 ? 'w' : '-') +
        (special
          ? bits & 1
            ? index === 2
              ? 't'
              : 's'
            : index === 2
              ? 'T'
              : 'S'
          : bits & 1
            ? 'x'
            : '-')
      )
    })
    .join('')
}
export function unixMode(value: string, base = 0, mask = 0, directory = false): number {
  if (/^[0-7]{3,4}$/.test(value)) return octalMode(value)
  const symbolic = value.replace(/^[dlcbps-](?=[rwxstST-]{9}$)/, '')
  if (/^[rwxstST-]{9}$/.test(symbolic)) {
    let mode = 0
    for (let group = 0; group < 3; group++) {
      const chars = symbolic.slice(group * 3, group * 3 + 3),
        shift = 6 - group * 3
      if (!/^[r-][w-][xstST-]$/.test(chars))
        throw new Error('Enter permissions in rwxrwxrwx order.')
      mode |=
        ((chars[0] === 'r' ? 4 : 0) +
          (chars[1] === 'w' ? 2 : 0) +
          (/[xst]/.test(chars[2]!) ? 1 : 0)) <<
        shift
      if (/[sS]/.test(chars[2]!) && group < 2) mode |= group === 0 ? 0o4000 : 0o2000
      if (/[tT]/.test(chars[2]!) && group === 2) mode |= 0o1000
    }
    return mode
  }
  let mode = base
  for (const clause of value.split(',')) {
    const match = /^([ugoa]*)([=+-])([rwxXstugo]*)$/.exec(clause.trim())
    if (!match) throw new Error('Use octal, rwxr-xr-x, or symbolic clauses such as u+rw,g=r,o=.')
    const who = match[1]!.includes('a') || !match[1] ? 'ugo' : match[1]!,
      operation = match[2]!,
      permissions = match[3]!
    let bits = 0,
      affected = 0
    for (const group of [...new Set(who)]) {
      const shift = group === 'u' ? 6 : group === 'g' ? 3 : 0
      let flags =
        (permissions.includes('r') ? 4 : 0) +
        (permissions.includes('w') ? 2 : 0) +
        (permissions.includes('x') || (permissions.includes('X') && (directory || !!(mode & 0o111)))
          ? 1
          : 0)
      for (const source of 'ugo')
        if (permissions.includes(source))
          flags |= (mode >>> (source === 'u' ? 6 : source === 'g' ? 3 : 0)) & 7
      bits |= flags << shift
      affected |= 7 << shift
      const special = group === 'u' ? 0o4000 : group === 'g' ? 0o2000 : 0o1000
      affected |= special
      if (group === 'o' ? permissions.includes('t') : permissions.includes('s')) bits |= special
    }
    if (!match[1]) {
      bits &= ~mask
      affected &= ~mask
    }
    mode =
      operation === '=' ? (mode & ~affected) | bits : operation === '+' ? mode | bits : mode & ~bits
  }
  return mode & 0o7777
}
export function chmodResult(value: string, input: KitInput) {
  const mask = octalMode(opt(input, 'umask', '022'))
  if (opt(input, 'chmodMode') === 'umask')
    return {
      umask: mask.toString(8).padStart(3, '0'),
      newFileMode: (0o666 & ~mask).toString(8).padStart(3, '0'),
      newDirectoryMode: (0o777 & ~mask).toString(8).padStart(3, '0'),
    }
  const mode = unixMode(
    value.trim() || '755',
    octalMode(opt(input, 'baseMode', '644')),
    mask,
    opt(input, 'directory') === 'true',
  )
  return {
    mode: mode.toString(8).padStart(mode & 0o7000 ? 4 : 3, '0'),
    permissions: unixSymbolic(mode),
    owner: { read: !!(mode & 0o400), write: !!(mode & 0o200), execute: !!(mode & 0o100) },
    group: { read: !!(mode & 0o040), write: !!(mode & 0o020), execute: !!(mode & 0o010) },
    others: { read: !!(mode & 0o004), write: !!(mode & 0o002), execute: !!(mode & 0o001) },
    setuid: !!(mode & 0o4000),
    setgid: !!(mode & 0o2000),
    sticky: !!(mode & 0o1000),
  }
}

/** Compact element-only indentation while preserving mixed content, CDATA and xml:space. */
export async function compactXml(text: string, removeComments = false) {
  const { XMLParser, XMLBuilder } = await import('fast-xml-parser')
  const options = {
    preserveOrder: true,
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    commentPropName: '#comment',
    cdataPropName: '#cdata',
    processEntities: false,
    trimValues: false,
    parseTagValue: false,
    ignoreDeclaration: false,
  }
  type Node = Record<string, unknown>
  function compact(nodes: Node[], preserve = false): Node[] {
    const mixed = nodes.some(
      (node) =>
        (typeof node['#text'] === 'string' && !!String(node['#text']).trim()) || '#cdata' in node,
    )
    return nodes.flatMap((node) => {
      if (removeComments && '#comment' in node) return []
      if (!preserve && !mixed && typeof node['#text'] === 'string' && !node['#text'].trim())
        return []
      const attributes = node[':@'] as Record<string, string> | undefined
      const keep =
        attributes?.['@_xml:space'] === 'preserve'
          ? true
          : attributes?.['@_xml:space'] === 'default'
            ? false
            : preserve
      return [
        Object.fromEntries(
          Object.entries(node).map(([key, value]) => [
            key,
            Array.isArray(value) && !key.startsWith('?') && !key.startsWith('#')
              ? compact(value as Node[], keep)
              : value,
          ]),
        ),
      ]
    })
  }
  return new XMLBuilder({ ...options, format: false }).build(
    compact(new XMLParser(options).parse(text)),
  ) as string
}
