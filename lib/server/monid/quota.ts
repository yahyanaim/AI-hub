import 'server-only'
import { createHash, randomUUID } from 'node:crypto'
import { redisEval, redisCommandResult } from '@/lib/server/redis'
import { socialTools, type SocialTool } from '@/lib/kits/social-media/catalog'
import { joinMs, minimumRemainingSeconds, ownerSeconds } from './timing'
import { endpoints } from './endpoints'
import { SocialError, type Lookup } from './input'

function limit(key: string, normal: number, max: number) {
  const env = process.env['MONID_' + key]
  if (!env?.trim()) return normal
  const n = Number(env)
  return Number.isSafeInteger(n) && n >= 0 ? Math.min(n, max) : 0
}
export const limits = () => ({
  hour: limit('HOURLY_LIMIT', 45, 50),
  day: limit('DAILY_LIMIT', 180, 200),
  all: limit('ALL_FREE_DAILY_LIMIT', 300, 300),
})
export function lifetime(group: SocialTool['group']) {
  const ttl = { search: 1800, metadata: 21600, comments: 3600, profile: 43200, transcript: 604800 }[
    group
  ]
  return limit('TTL_' + group.toUpperCase(), ttl, ttl)
}
export const enabled = () =>
  process.env.MONID_ENABLED === 'true' && !!process.env.MONID_API_KEY?.trim()
const root = 'aihub:{monid}:v1:'
export type Identity = { ip: string; device: string; user?: string }
function cacheHash(lookup: Lookup) {
  return createHash('sha256')
    .update(JSON.stringify([endpoints[lookup.slug], lookup.value, lookup.url]))
    .digest('hex')
}
export const lease = (lookup: Lookup) => ({ token: randomUUID(), hash: cacheHash(lookup), lookup })

// One read for the current batch, with no reservations, new lookups or TTL changes.
export async function cachedPosts(lookups: Lookup[]) {
  if (!lookups.length || lookups.length > 25 || !lifetime('metadata')) return []
  const hashes = lookups.map(cacheHash)
  const reply = await redisCommandResult<(string | null)[]>([
    'MGET',
    ...hashes.map((hash) => root + hash + ':result'),
  ])
  if (!reply.ok || !Array.isArray(reply.result) || reply.result.length !== hashes.length) return []
  return reply.result.map((data, i) => ({ hash: hashes[i]!, data }))
}
type Lease = ReturnType<typeof lease>
const clock = `
 local base=KEYS[1]
 local t=redis.call('TIME')
 local now=tonumber(t[1])
 local day=math.floor(now/86400)
 local stats=base..'stats:'..day
 local hour=base..'hour'
 local active=base..'active'
 local stop=base..'disabled'
 local breaker=base..'breaker'
 local function metric(field,by)
   local value=redis.call('HINCRBY',stats,field,by or 1)
   redis.call('EXPIRE',stats,172800)
   return value
 end
 local function block(reason)
   metric('blocked')
   return {reason}
 end
`
// The clock, buckets, checks and reservation all run on the same Redis primary.
// Cache hits consume personal burst limits but never consume upstream capacity.
const admission =
  clock +
  `
 local key=base..ARGV[1]
 local token=ARGV[2]
 if redis.call('EXISTS',stop)==1 then return block('disabled') end
 for i=8,#ARGV do
   local actor=base..'actor:'..ARGV[i]
   local minute=actor..':'..math.floor(now/60)
   local hits=redis.call('INCR',minute)
   if hits==1 then redis.call('EXPIRE',minute,65) end
   if hits>12 then return block('rate') end
 end
 local cached=redis.call('GET',key..':result')
 if cached then metric('hits') return {'hit',cached} end
 if redis.call('EXISTS',key..':owner')==1 then metric('joined') return {'join'} end
 if redis.call('EXISTS',breaker)==1 then return block('busy') end
 redis.call('ZREMRANGEBYSCORE',hour,'-inf',now-3600)
 if redis.call('ZCARD',hour)>=tonumber(ARGV[3])
   or tonumber(redis.call('HGET',stats,'used') or 0)>=tonumber(ARGV[4])
   or tonumber(redis.call('GET',base..'free:'..day) or 0)>=tonumber(ARGV[5])
 then return block('quota') end
 redis.call('ZREMRANGEBYSCORE',active,'-inf',now)
 if redis.call('ZCARD',active)>=3 then return block('busy') end
 for i=8,#ARGV do
   local cap= i==8 and 20 or 8
   if tonumber(redis.call('HGET',base..'personal:'..day,ARGV[i]) or 0)>=cap then return block('rate') end
 end
 for i=8,#ARGV do redis.call('HINCRBY',base..'personal:'..day,ARGV[i],1) end
 redis.call('EXPIRE',base..'personal:'..day,90000)
 redis.call('SET',key..':owner',token,'EX',${ownerSeconds})
 redis.call('ZADD',active,now+${ownerSeconds},token)
 redis.call('EXPIRE',active,${ownerSeconds + 5})
 redis.call('ZADD',hour,now,token)
 redis.call('EXPIRE',hour,3650)
 redis.call('INCR',base..'free:'..day)
 redis.call('EXPIRE',base..'free:'..day,90000)
 metric('used')
 metric('platform:'..ARGV[6])
 metric('tool:'..ARGV[7])
 return {'run',tostring(day)}
`
const confirm =
  clock +
  `
 if redis.call('EXISTS',stop)==1 then return 'disabled' end
 if redis.call('EXISTS',breaker)==1 or tostring(day)~=ARGV[3]
   or redis.call('GET',base..ARGV[1]..':owner')~=ARGV[2]
   or redis.call('TTL',base..ARGV[1]..':owner')<tonumber(ARGV[4])
   or not redis.call('ZSCORE',hour,ARGV[2]) then return 'busy' end
 return 'ok'
`
const settle =
  clock +
  `
 local key=base..ARGV[1]
 if redis.call('GET',key..':owner')~=ARGV[2] then return 0 end
 redis.call('ZREM',active,ARGV[2])
 redis.call('DEL',key..':owner')
 metric('elapsed',tonumber(ARGV[3]))
 metric('completed')
 local failures=base..'failures'
 if ARGV[4]=='ok' then
   redis.call('DEL',failures)
   if redis.call('EXISTS',stop)==1 then return 0 end
   redis.call('SET',key..':result',ARGV[5],'EX',ARGV[6])
 elseif ARGV[4]=='busy' or ARGV[4]=='disabled' or ARGV[4]=='input' then
   metric('blocked')
 else
   metric('errors')
   local n=redis.call('INCR',failures)
   redis.call('EXPIRE',failures,300)
   if ARGV[4]=='quota' or ARGV[4]=='unverified' or n>=3 then
     local seconds=ARGV[4]=='quota' and 3600 or 300
     if redis.call('TTL',breaker)<seconds then redis.call('SET',breaker,ARGV[4],'EX',seconds) end
   end
 end
 return 1
`
const observe =
  clock +
  `
 redis.call('ZREMRANGEBYSCORE',hour,'-inf',now-3600)
 return {redis.call('EXISTS',stop),redis.call('TTL',breaker),redis.call('ZCARD',hour),
 tonumber(redis.call('GET',base..'free:'..day) or 0),redis.call('HGETALL',stats)}
`
const waitForLeader = `
 local key=KEYS[1]..ARGV[1]
 if redis.call('EXISTS',KEYS[1]..'disabled')==1 then return {'disabled'} end
 local result=redis.call('GET',key..':result')
 if result then return {'hit',result} end
 if redis.call('EXISTS',key..':owner')==1 then return {'join'} end
 return {'busy'}
`
export async function reserve({ lookup, token, hash }: Lease, who: Identity) {
  const { hour, day, all } = limits()
  const args = [
    hash,
    token,
    hour,
    day,
    all,
    socialTools[lookup.slug].platform,
    lookup.slug,
    'ip:' + who.ip,
    'dev:' + who.device,
  ]
  if (who.user) args.push('user:' + who.user)
  const reply = await redisEval<string[]>(admission, [root], args)
  if (!Array.isArray(reply)) throw new SocialError('offline')
  const [state, value] = reply
  if (state === 'run' && typeof value === 'string') return { state, day: value } as const
  if (state === 'hit' && typeof value === 'string') return { state, value } as const
  if (state === 'join') return { state } as const
  if (state === 'rate' || state === 'quota') throw new SocialError(state, 429)
  if (state === 'busy' || state === 'disabled') throw new SocialError(state)
  throw new SocialError('offline')
}
export async function confirmLease(job: Lease, day: string) {
  const ok = await redisEval<string>(
    confirm,
    [root],
    [job.hash, job.token, day, minimumRemainingSeconds(job.lookup.slug)],
  )
  if (ok !== 'ok') throw new SocialError(ok === 'disabled' || ok === 'busy' ? ok : 'offline')
}
export async function finish(job: Lease, elapsed: number, code: string, data = '', empty = false) {
  const ttl = Math.min(lifetime(socialTools[job.lookup.slug].group), empty ? 45 : Infinity)
  const result = await redisEval<number>(
    settle,
    [root],
    [job.hash, job.token, Math.max(0, Math.round(elapsed)), code, data, ttl],
  )
  if (result !== 1) throw new SocialError('offline')
}
export async function readJoined({ hash, lookup }: Lease) {
  const deadline = Date.now() + joinMs(lookup.slug)
  let delay = 250
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, Math.min(delay, deadline - Date.now())))
    delay = Math.min(delay * 2, 5000)
    const reply = await redisEval<string[]>(waitForLeader, [root], [hash])
    if (!Array.isArray(reply)) throw new SocialError('offline')
    if (reply[0] === 'hit' && typeof reply[1] === 'string') return reply[1]
    if (reply[0] !== 'join') throw new SocialError(reply[0] === 'disabled' ? 'disabled' : 'busy')
  }
  throw new SocialError('busy')
}

export async function switchOff(disabled: boolean) {
  const result = await redisCommandResult(
    disabled ? ['SET', root + 'disabled', '1'] : ['DEL', root + 'disabled'],
  )
  if (!result.ok) throw new SocialError('offline')
}
export async function status() {
  const data = await redisEval<[number, number, number, number, string[]]>(observe, [root], [])
  if (!Array.isArray(data) || !Array.isArray(data[4])) throw new SocialError('offline')
  const [disabled, breaker, hour, all, flat] = data
  const counts: Record<string, number> = {}
  for (let i = 0; i < flat.length; i += 2) counts[flat[i]!] = Number(flat[i + 1])
  const used = counts.used || 0,
    hits = counts.hits || 0
  const cap = limits()
  return {
    enabled: enabled(),
    disabled: !!disabled,
    breaker: Math.max(0, breaker),
    limits: cap,
    hour,
    day: used,
    all,
    blocked: counts.blocked || 0,
    errors: counts.errors || 0,
    joined: counts.joined || 0,
    hits,
    ratio: hits + used ? Math.round((hits * 100) / (hits + used)) : null,
    average: counts.completed ? Math.round((counts.elapsed ?? 0) / counts.completed) : null,
    platforms: Object.fromEntries(
      ['YouTube', 'TikTok', 'Reddit'].map((k) => [k, counts['platform:' + k] || 0]),
    ),
    tools: Object.fromEntries(Object.keys(socialTools).map((k) => [k, counts['tool:' + k] || 0])),
  }
}
