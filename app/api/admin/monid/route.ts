import { NextRequest, NextResponse } from 'next/server'
import { getAdminFromRequest, isCrossSiteRequest } from '@/lib/server/auth'
import { recordAdminAudit } from '@/lib/server/admin-metrics'
import { status, switchOff } from '@/lib/server/monid/quota'
import { boundedJson, record } from '@/lib/server/monid/input'

const send = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
export async function GET(request: NextRequest) {
  if (!(await getAdminFromRequest(request))) return send({ error: 'unauthorized' }, 401)
  try {
    return send(await status())
  } catch {
    return send({ error: 'offline' }, 503)
  }
}
export async function POST(request: NextRequest) {
  if (isCrossSiteRequest(request)) return send({ error: 'forbidden' }, 403)
  if (!(await getAdminFromRequest(request))) return send({ error: 'unauthorized' }, 401)
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json')
    return send({ error: 'input' }, 415)
  const body = await boundedJson(request, 128).catch(() => null)
  if (!record(body) || typeof body.disabled !== 'boolean' || Object.keys(body).length !== 1)
    return send({ error: 'input' }, 400)
  try {
    await switchOff(body.disabled)
    await recordAdminAudit('monid_switch', 'global', 'disabled=' + String(body.disabled))
    return send(await status())
  } catch {
    return send({ error: 'offline' }, 503)
  }
}
