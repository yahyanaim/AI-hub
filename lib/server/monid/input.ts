import 'server-only'
import {
  isSocialSlug,
  socialTools,
  type SocialField,
  type SocialSlug,
} from '@/lib/kits/social-media/catalog'

export class SocialError extends Error {
  constructor(
    public code:
      | 'input'
      | 'unverified'
      | 'provider'
      | 'offline'
      | 'rate'
      | 'quota'
      | 'busy'
      | 'timeout'
      | 'disabled',
    public status = 503,
  ) {
    super(code)
  }
}
export function record(obj: unknown): obj is Record<string, unknown> {
  return !!obj && typeof obj === 'object' && !Array.isArray(obj)
}

export async function boundedJson(source: Request | Response, max: number): Promise<unknown> {
  const stream = source.body?.getReader()
  if (!stream) throw new Error('missing body')
  const bytes: Uint8Array[] = []
  let length = 0
  for (;;) {
    const { done, value } = await stream.read()
    if (done) break
    length += value.byteLength
    if (length > max) {
      await stream.cancel()
      throw new Error('size')
    }
    bytes.push(value)
  }
  return JSON.parse(Buffer.concat(bytes).toString('utf8'))
}
export type Lookup = { slug: SocialSlug; value: string; url?: string }
function invalid(): never {
  throw new SocialError('input', 400)
}

function parseTarget(field: SocialField, raw: string): { value: string; url?: string } {
  if (!raw || /[\u0000-\u001f\u007f\\\u202a-\u202e\u2066-\u2069]/u.test(raw) || raw.length > 512)
    return invalid()
  if (field === 'query') {
    const value = raw.replace(/\s+/gu, ' ')
    if (value.length > 120 || /[:/]{2}|www\.|[<>]/iu.test(value)) return invalid()
    return { value }
  }
  let host = '',
    path = raw,
    link: URL | undefined
  if (/^https:\/\//i.test(raw)) {
    try {
      link = new URL(raw)
    } catch {
      return invalid()
    }
    if (
      link.username ||
      link.password ||
      link.port ||
      link.hash ||
      /%|\/\.\.?(\/|$)/.test(raw.split('?')[0]!)
    )
      return invalid()
    host = link.hostname.replace(/^(www|m)\./, '')
    path = link.pathname.slice(1).replace(/\/$/, '')
    if (!path) return invalid()
  }
  if (field === 'video') {
    if (link && host !== 'youtube.com' && host !== 'youtu.be') return invalid()
    const value =
      host === 'youtube.com'
        ? path === 'watch'
          ? link?.searchParams.get('v')
          : path.match(/^(?:shorts|live|embed)\/([\w-]+)$/)?.[1]
        : path
    if (!value || !/^[\w-]{11}$/.test(value)) return invalid()
    return { value, url: 'https://www.youtube.com/watch?v=' + value }
  }
  if (field === 'channel') {
    if (link && host !== 'youtube.com') return invalid()
    const value = path.replace(/^channel\//, '')
    if (!/^(?:UC[\w-]{22}|@[\p{L}\p{N}_.-]{3,30})$/u.test(value)) return invalid()
    return {
      value,
      url: 'https://www.youtube.com/' + (value.startsWith('@') ? '' : 'channel/') + value,
    }
  }
  if (field === 'creator' || field === 'clip') {
    if (link && host !== 'tiktok.com') return invalid()
    if (field === 'clip') {
      const clip = path.match(/^@([\w.]{1,24})\/video\/(\d{15,22})$/)
      if (clip && link)
        return {
          value: clip[2]!,
          url: 'https://www.tiktok.com/@' + clip[1]!.toLowerCase() + '/video/' + clip[2],
        }
      if (!link && /^\d{15,22}$/.test(path)) return { value: path }
      return invalid()
    }
    if (link && !path.startsWith('@')) return invalid()
    const value = path.replace(/^@/, '').toLowerCase()
    if (!/^[\w.]{1,24}$/.test(value) || value.endsWith('.')) return invalid()
    return { value, url: 'https://www.tiktok.com/@' + value }
  }
  if (link && host !== 'reddit.com' && !(field === 'post' && host === 'redd.it')) return invalid()
  if (field === 'post') {
    const id =
      host === 'reddit.com'
        ? path.match(/^(?:r\/\w{2,21}\/)?comments\/([a-z0-9]{3,12})(?:\/[\w-]+)?$/i)?.[1]
        : path.replace(/^t3_/, '')
    if (!id || !/^[a-z0-9]{3,12}$/i.test(id)) return invalid()
    const value = id.toLowerCase()
    return { value, url: 'https://www.reddit.com/comments/' + value + '/' }
  }
  const prefix = field === 'user' ? /^\/?(u|user)\//i : /^\/?r\//i
  if (link && !prefix.test(path)) return invalid()
  const value = path.replace(prefix, '').toLowerCase()
  if (!(field === 'user' ? /^[\w-]{3,20}$/ : /^\w{2,21}$/).test(value)) return invalid()
  return {
    value,
    url: 'https://www.reddit.com/' + (field === 'user' ? 'user/' : 'r/') + value + '/',
  }
}
export function parseLookup(body: unknown): Lookup {
  if (
    !record(body) ||
    !isSocialSlug(body.slug) ||
    typeof body.value !== 'string' ||
    Object.keys(body).some((k) => !['slug', 'value'].includes(k))
  )
    return invalid()
  const { slug } = body
  const { field } = socialTools[slug]
  return { slug, ...parseTarget(field, body.value.trim().normalize('NFC')) }
}
