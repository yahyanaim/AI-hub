import 'server-only'
import { socialTools, type SocialField } from '@/lib/kits/social-media/catalog'
import { endpoints } from './endpoints'
import { record, SocialError, type Lookup } from './input'

function reject(): never {
  throw new SocialError('unverified')
}

// Current /inspect uses a nested USD amount. The documented /run envelope
// may alternatively represent USD as an explicit currency and a numeric amount.
export function ensureFree(price: unknown, allowFlatResponse = false) {
  if (
    !record(price) ||
    price.type !== 'PER_CALL' ||
    Object.keys(price).some(
      (key) => !['type', 'amount', 'currency', 'flatFee', 'notes'].includes(key),
    ) ||
    (price.flatFee != null && price.flatFee !== 0) ||
    (price.notes != null && (!Array.isArray(price.notes) || price.notes.length !== 0))
  )
    reject()
  const amount = price.amount
  if (allowFlatResponse && amount === 0 && price.currency === 'USD') return
  if (
    !record(amount) ||
    amount.value !== 0 ||
    amount.currency !== 'USD' ||
    (price.currency !== undefined && price.currency !== 'USD') ||
    Object.keys(amount).some((key) => key !== 'value' && key !== 'currency')
  )
    reject()
}

// Fixed field mapping verified with all 17 authenticated sft inspections.
const primary: Record<SocialField, string> = {
  query: 'query',
  video: 'video',
  clip: 'video',
  channel: 'channel',
  creator: 'handle',
  user: 'handle',
  community: 'subreddit',
  post: 'post',
}
export type MonidInput = { body: Record<string, string | number> }

function validate(value: string | number, rule: unknown) {
  if (
    !record(rule) ||
    Object.keys(rule).some(
      (k) =>
        ![
          'type',
          'description',
          'minLength',
          'maxLength',
          'minimum',
          'maximum',
          'default',
          'enum',
        ].includes(k),
    )
  )
    reject()
  if (rule.enum !== undefined && (!Array.isArray(rule.enum) || !rule.enum.includes(value))) reject()
  const numeric = typeof value === 'number'
  if (numeric ? rule.type !== 'integer' || !Number.isSafeInteger(value) : rule.type !== 'string')
    reject()
  const min = numeric ? rule.minimum : rule.minLength
  const max = numeric ? rule.maximum : rule.maxLength
  if (
    typeof min !== 'number' ||
    typeof max !== 'number' ||
    !Number.isSafeInteger(min) ||
    !Number.isSafeInteger(max) ||
    min < 0 ||
    max < min
  )
    reject()
  const n = numeric ? value : Array.from(value).length
  if (n < min || n > max) throw new SocialError('input', 400)
}

export function bindSchema(lookup: Lookup, inspection: unknown): MonidInput {
  const { slug, value } = lookup
  const { field, group } = socialTools[slug]
  if (
    !record(inspection) ||
    inspection.provider !== 'sft' ||
    inspection.endpoint !== endpoints[slug] ||
    inspection.method !== 'POST' ||
    inspection.async === true ||
    inspection.error != null ||
    inspection.success === false ||
    !record(inspection.offer) ||
    inspection.offer.label !== 'Free tier' ||
    !Array.isArray(inspection.notes) ||
    inspection.notes.length !== 0
  )
    reject()
  ensureFree(inspection.price)
  const input = inspection.input
  if (
    !record(input) ||
    input.bodyType !== 'json' ||
    Object.keys(input).some((k) => k !== 'body' && k !== 'bodyType')
  )
    reject()
  const schema = input.body
  const name = primary[field]
  if (
    !record(schema) ||
    schema.type !== 'object' ||
    schema.additionalProperties !== false ||
    !record(schema.properties) ||
    !Array.isArray(schema.required) ||
    schema.required.length !== 1 ||
    schema.required[0] !== name ||
    !Object.hasOwn(schema.properties, name) ||
    Object.keys(schema).some(
      (k) =>
        ![
          '$schema',
          'type',
          'properties',
          'required',
          'additionalProperties',
          'description',
          'title',
        ].includes(k),
    )
  )
    reject()
  const props = schema.properties
  validate(value, props[name])
  const body: MonidInput['body'] = { [name]: value }
  if (group === 'search' || group === 'comments') {
    if (!record(props.limit) || typeof props.limit.maximum !== 'number') reject()
    // Free list endpoints return one page. Use the published cap for that endpoint.
    const limit = props.limit.maximum
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 25) reject()
    validate(limit, props.limit)
    body.limit = limit
  }
  return { body }
}
