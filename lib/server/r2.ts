import 'server-only'
import { createHash, createHmac } from 'node:crypto'

type R2Config = {
  accountId: string
  accessKeyId: string
  secretAccessKey: string
  bucket: string
}

function getR2Config(): R2Config | null {
  const accountId = process.env.R2_ACCOUNT_ID?.trim()
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim()
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim()
  const bucket = process.env.R2_BUCKET?.trim()
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null
  return { accountId, accessKeyId, secretAccessKey, bucket }
}

export function isR2Configured(): boolean {
  return getR2Config() !== null
}

function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex')
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest()
}

function encodeR2Key(key: string): string {
  return key
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/')
}

async function signedR2Request(opts: {
  method: 'GET' | 'PUT' | 'DELETE'
  key: string
  body?: Buffer
  contentType?: string
}): Promise<Response | null> {
  const cfg = getR2Config()
  if (!cfg) return null

  const host = `${cfg.accountId}.r2.cloudflarestorage.com`
  const canonicalUri = `/${encodeURIComponent(cfg.bucket)}/${encodeR2Key(opts.key)}`
  const url = `https://${host}${canonicalUri}`

  const now = new Date()
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '')
  const dateStamp = amzDate.slice(0, 8)
  const region = 'auto'
  const service = 's3'

  const payload = opts.body ?? Buffer.alloc(0)
  const payloadHash = sha256Hex(payload)

  const headers: Record<string, string> = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  }
  if (opts.contentType) {
    headers['content-type'] = opts.contentType
  }

  const sortedHeaderKeys = Object.keys(headers).sort()
  const canonicalHeaders = sortedHeaderKeys.map((k) => `${k}:${headers[k]}\n`).join('')
  const signedHeaders = sortedHeaderKeys.join(';')

  const canonicalRequest = [
    opts.method,
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n')

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n')

  const kDate = hmacSha256(`AWS4${cfg.secretAccessKey}`, dateStamp)
  const kRegion = hmacSha256(kDate, region)
  const kService = hmacSha256(kRegion, service)
  const kSigning = hmacSha256(kService, 'aws4_request')
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex')

  const authorization = `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`

  return fetch(url, {
    method: opts.method,
    headers: {
      ...headers,
      Authorization: authorization,
    },
    body: opts.method === 'PUT' ? new Uint8Array(payload) : undefined,
    cache: 'no-store',
  })
}

export async function r2PutObject(
  key: string,
  body: Buffer | string,
  contentType = 'application/octet-stream'
): Promise<boolean> {
  try {
    const buf = typeof body === 'string' ? Buffer.from(body, 'utf8') : body
    const res = await signedR2Request({ method: 'PUT', key, body: buf, contentType })
    return Boolean(res && res.ok)
  } catch {
    return false
  }
}

export async function r2GetObject(key: string): Promise<Buffer | null> {
  try {
    const res = await signedR2Request({ method: 'GET', key })
    if (!res || !res.ok) return null
    const ab = await res.arrayBuffer()
    return Buffer.from(ab)
  } catch {
    return null
  }
}

export async function r2DeleteObject(key: string): Promise<boolean> {
  try {
    const res = await signedR2Request({ method: 'DELETE', key })
    return Boolean(res && (res.ok || res.status === 404))
  } catch {
    return false
  }
}
