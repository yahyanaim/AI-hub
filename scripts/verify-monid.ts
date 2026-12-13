// Opt-in contract check. No user data and no calls to /run.
import { existsSync } from 'node:fs'
import { socialTools, type SocialSlug, type SocialField } from '../lib/kits/social-media/catalog'
import { endpoints } from '../lib/server/monid/endpoints'
import { parseLookup, SocialError } from '../lib/server/monid/input'
import { inspect } from '../lib/server/monid/client'

const examples: Record<SocialField, string> = {
  query: 'sample',
  channel: 'UC' + 'a'.repeat(22),
  video: 'abcdefghijk',
  creator: 'example',
  clip: 'https://www.tiktok.com/@example/video/1234567890123456789',
  community: 'example',
  post: 'abcd123',
  user: 'example',
}
async function main() {
  if (!process.env.MONID_API_KEY && existsSync('.env.local')) process.loadEnvFile('.env.local')
  if (!process.env.MONID_API_KEY?.trim()) {
    console.error(
      'Set the server-only MONID_API_KEY in .env.local or the environment before inspecting contracts.',
    )
    process.exitCode = 1
    return
  }
  for (const slug of Object.keys(endpoints) as SocialSlug[]) {
    const value = examples[socialTools[slug].field]
    try {
      const { body } = await inspect(parseLookup({ slug, value }))
      console.log(
        endpoints[slug],
        'free, validated fields',
        Object.keys(body).join(', '),
        body.limit ? 'limit ' + body.limit : '',
      )
    } catch (e) {
      console.error(endpoints[slug], e instanceof SocialError ? e.code : 'unavailable')
      process.exitCode = 1
      if (e instanceof SocialError && e.code === 'quota') break
    }
  }
}
void main()
