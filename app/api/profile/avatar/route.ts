import { NextRequest, NextResponse } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import { getActiveUserSessionFromRequest } from '@/lib/server/user-session'
import { cloudinaryUploadImage, isCloudinaryConfigured } from '@/lib/server/cloudinary'
import { updateUserProfile } from '@/lib/server/user-profile'

const NO_STORE = { 'Cache-Control': 'no-store' }
const MAX_AVATAR_BYTES = 5 * 1024 * 1024 // 5 MB raw cap (client compresses to ~30 KB WebP before upload)

function detectImageMime(buf: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buf.length < 12) return null
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return 'image/png'
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp'
  }
  return null
}

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE })
  }
  const session = await getActiveUserSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'Please sign in first.' }, { status: 401, headers: NO_STORE })
  }

  const ip = getClientIp(req)
  if (await checkRateLimit('profile_avatar', `${ip}:${session.username}`, 12, 3600)) {
    return NextResponse.json({ error: 'Too many photo uploads. Please wait.' }, { status: 429, headers: NO_STORE })
  }

  let formData: FormData
  try {
    formData = await req.formData()
  } catch {
    return NextResponse.json({ error: 'Invalid upload payload.' }, { status: 400, headers: NO_STORE })
  }

  const file = formData.get('avatar')
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Please select an image file.' }, { status: 400, headers: NO_STORE })
  }
  if (file.size === 0 || file.size > MAX_AVATAR_BYTES) {
    return NextResponse.json({ error: 'Image must be smaller than 5 MB.' }, { status: 400, headers: NO_STORE })
  }

  const buf = Buffer.from(await file.arrayBuffer())
  const mime = detectImageMime(buf)
  if (!mime) {
    return NextResponse.json(
      { error: 'Unsupported image format. Upload JPG, PNG, or WebP.' },
      { status: 400, headers: NO_STORE }
    )
  }

  let avatarUrl: string | null = null
  if (isCloudinaryConfigured()) {
    const uploaded = await cloudinaryUploadImage(`aihunt/avatars/${session.username}`, buf, mime)
    if (!uploaded) {
      return NextResponse.json(
        { error: 'Could not store photo in Cloudinary right now. Please try again.' },
        { status: 502, headers: NO_STORE }
      )
    }
    avatarUrl = `${uploaded}${uploaded.includes('?') ? '&' : '?'}v=${Date.now()}`
  } else {
    if (buf.length > 85_000) {
      return NextResponse.json(
        { error: 'Cloudinary storage is not configured in this environment. Please use an image under 85 KB.' },
        { status: 503, headers: NO_STORE }
      )
    }
    avatarUrl = `data:${mime};base64,${buf.toString('base64')}`
  }

  const saved = await updateUserProfile(session.username, { avatarUrl })
  if (!saved.ok) {
    return NextResponse.json({ error: saved.error }, { status: 500, headers: NO_STORE })
  }

  return NextResponse.json(
    { ok: true, avatarUrl: saved.profile.avatarUrl, profile: saved.profile },
    { headers: NO_STORE }
  )
}
