import Image from 'next/image'
import { isSocialSlug, socialTools } from '@/lib/kits/social-media/catalog'

export function SocialLogo({ slug, size = 28 }: { slug: string; size?: number }) {
  if (!isSocialSlug(slug)) return null
  const platform = socialTools[slug].platform
  return (
    <Image
      src={'/kits/brands/' + platform.toLowerCase() + '.svg'}
      unoptimized
      width={size}
      height={size}
      alt=""
      className="shrink-0 rounded-md bg-white p-0.5"
    />
  )
}
