import 'server-only'
import { createHmac } from 'node:crypto'
import { socialTools, type SocialResult, type SocialSlug } from '@/lib/kits/social-media/catalog'
import { fillPost, missingPostId, redditPostId } from '@/lib/kits/social-media/reddit'
import { boundedJson, parseLookup, record, SocialError, type Lookup } from './input'
import { endpoints } from './endpoints'
import { bindSchema, type MonidInput } from './schema'
import { executionMs, inspectionMs } from './timing'
import { readRun } from './results'
import {
  cachedPosts,
  confirmLease,
  enabled,
  finish,
  lease,
  lifetime,
  readJoined,
  reserve,
  type Identity,
} from './quota'

async function post(action: 'inspect' | 'run', slug: SocialSlug, input?: MonidInput) {
  const key = process.env.MONID_API_KEY?.trim()
  if (!key) throw new SocialError('disabled')
  const budget = action === 'inspect' ? inspectionMs : executionMs(slug)
  const signal = AbortSignal.timeout(budget)
  try {
    const response = await fetch('https://api.monid.ai/v1/' + action, {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ provider: 'sft', endpoint: endpoints[slug], input }),
    })
    if (response.status === 504) throw new SocialError('timeout', 504)
    if (response.status === 429) throw new SocialError('quota', 429)
    if ([401, 402, 403].includes(response.status)) throw new SocialError('unverified')
    if (response.status !== 200) throw new SocialError('provider', 502)
    const body = await boundedJson(response, action === 'inspect' ? 64000 : 1000000)
    if (JSON.stringify(body).includes(key)) throw new SocialError('provider', 502)
    return body
  } catch (error) {
    if (error instanceof SocialError) throw error
    if (signal.aborted || (error instanceof Error && error.name === 'TimeoutError')) {
      console.warn('Monid deadline reached', { slug, action, budget })
      throw new SocialError('timeout', 504)
    }
    throw new SocialError('provider', 502)
  }
}
export async function inspect(lookup: Lookup) {
  const details = await post('inspect', lookup.slug)
  return bindSchema(lookup, details)
}

function sign(hash: string, payload: string) {
  return createHmac('sha256', process.env.MONID_API_KEY!.trim())
    .update('cache:' + hash + ':' + payload)
    .digest('hex')
}
function cached(hash: string, data: string): SocialResult {
  const payload = data.slice(64)
  if (!payload || sign(hash, payload) !== data.slice(0, 64)) throw new SocialError('offline')
  const value = JSON.parse(payload)
  if (!record(value) || !Array.isArray(value.rows) || typeof value.fetchedAt !== 'string')
    throw new SocialError('offline')
  return value as SocialResult
}
// Search can return only a title and subreddit. Reuse verified post details
// without copying them into the search cache or running Monid on a cache miss.
async function present(slug: SocialSlug, result: SocialResult, fromCache: boolean) {
  const entry = { result, cached: fromCache }
  if (slug !== 'reddit-search' && slug !== 'subreddit-explorer') return entry
  const ids = [...new Set(result.rows.map(missingPostId).filter((id): id is string => !!id))]
  const replies = await cachedPosts(
    ids.map((value) => parseLookup({ slug: 'reddit-post-analyzer', value })),
  )
  const posts = new Map<string, SocialResult['rows'][number]>()
  for (const [i, { hash, data }] of replies.entries()) {
    if (typeof data !== 'string') continue
    try {
      const post = cached(hash, data).rows[0]
      if (post && redditPostId(post.url) === ids[i]) posts.set(ids[i]!, post)
    } catch {
      // A corrupt optional entry must not replace a valid search result.
    }
  }
  if (!posts.size) return entry
  const rows = result.rows.map((row) => {
    const id = missingPostId(row)
    const post = id && posts.get(id)
    return post ? fillPost(row, post) : row
  })
  const enriched = { ...result, rows }
  if (Buffer.byteLength(JSON.stringify(enriched)) > 240000) return entry
  return { result: enriched, cached: fromCache, detailedPosts: [...posts.keys()] }
}

export async function execute(lookup: Lookup, who: Identity) {
  if (!enabled() || !lifetime(socialTools[lookup.slug].group)) throw new SocialError('disabled')
  const job = lease(lookup)
  const access = await reserve(job, who)
  if (access.state !== 'run') {
    const data = access.state === 'hit' ? access.value : await readJoined(job)
    return present(lookup.slug, cached(job.hash, data), true)
  }
  const start = Date.now()
  let result: SocialResult
  try {
    const input = await inspect(lookup)
    await confirmLease(job, access.day)
    result = readRun(await post('run', lookup.slug, input), lookup)
  } catch (err) {
    const safe = err instanceof SocialError ? err : new SocialError('provider', 502)
    await finish(job, Date.now() - start, safe.code)
    throw safe
  }
  const payload = JSON.stringify(result)
  await finish(
    job,
    Date.now() - start,
    'ok',
    sign(job.hash, payload) + payload,
    result.rows.length === 0,
  )
  return present(lookup.slug, result, false)
}
